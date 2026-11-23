import 'dart:math';
import 'api.dart';

const terminalPayments = {'SUCCEEDED', 'REJECTED', 'CANCELLED', 'COMPENSATED'};
String paymentLabel(String status) =>
    const {
      'SUCCEEDED': 'Compra confirmada',
      'REJECTED': 'Pago rechazado',
      'CANCELLED': 'Pago cancelado',
      'COMPENSATED': 'Importe devuelto al saldo',
      'ADMITTING': 'Validando reserva',
      'PAYING': 'Canjeando tickets',
      'CANCELLING': 'Cancelación en proceso',
      'FINALIZING': 'Confirmando resultado',
      'COMPENSATING': 'Devolución al saldo en proceso',
    }[status] ??
    'Procesando pago';

bool ticketAvailable(Map<String, dynamic> ticket) =>
    ticket['status'] == 'AVAILABLE' &&
    DateTime.parse(
      ticket['ticket']['payload']['expiresAt'] as String,
    ).isAfter(DateTime.now());

class PaymentAttempt {
  PaymentAttempt(this.id, this.orderId, this.ownerId, List<String> ids)
    : ticketIds = List.unmodifiable(ids);
  final String id, orderId, ownerId;
  final List<String> ticketIds;
  Map<String, dynamic>? authorization, result;
  bool submitted = false;
  bool readOnly = false;
}

class PaymentFlow {
  PaymentFlow._(this.api);
  final ShopApi api;
  static final _flows = Expando<PaymentFlow>();
  static PaymentFlow forApi(ShopApi api) => _flows[api] ??= PaymentFlow._(api);
  final _attempts = <String, PaymentAttempt>{};
  final _running = <String, Future<Map<String, dynamic>>>{};
  final _runningTickets = <String, String>{};
  String get _owner => api.user?['id'] as String? ?? '';
  PaymentAttempt? attempt(String orderId) => _attempts['$_owner/$orderId'];

  Future<Map<String, dynamic>?> recover(String orderId) async {
    final owner = _owner, session = api.sessionVersion;
    if (owner.isEmpty) {
      throw const ApiError('Inicia sesión para consultar pagos.', status: 401);
    }
    final result = await api.paymentForOrder(orderId);
    if (owner != _owner || session != api.sessionVersion) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    if (result != null) {
      final slot = '$owner/$orderId';
      var current = _attempts[slot];
      if (current == null || current.id != result['id']) {
        current = PaymentAttempt(result['id'] as String, orderId, owner, [])
          ..readOnly = true;
        _attempts[slot] = current;
      }
      current.submitted = true;
      current.result = result;
    }
    return result;
  }

  Future<Map<String, dynamic>> pay(
    String orderId,
    List<String> ids,
    String password,
  ) async {
    final owner = _owner;
    if (owner.isEmpty) {
      throw const ApiError('Inicia sesión para pagar.', status: 401);
    }
    final sorted = [...ids]..sort();
    if (sorted.isEmpty ||
        sorted.length > 20 ||
        sorted.toSet().length != sorted.length) {
      throw const ApiError('Selecciona de 1 a 20 tickets distintos.');
    }
    final slot = '$owner/$orderId';
    final previous = _attempts[slot];
    if (previous?.readOnly == true) {
      return _query(previous!);
    }
    if (previous != null && previous.ticketIds.join(',') != sorted.join(',')) {
      throw const ApiError(
        'Este pago ya tiene tickets asignados. Consulta su resultado sin crear otra operación.',
      );
    }
    final running = _running[slot];
    if (running != null) {
      if (_runningTickets[slot] != sorted.join(',')) {
        throw const ApiError(
          'Ya hay una confirmación en curso con otra selección.',
        );
      }
      return running;
    }
    _runningTickets[slot] = sorted.join(',');
    final work = _pay(slot, owner, orderId, sorted, password);
    _running[slot] = work;
    try {
      return await work;
    } finally {
      if (identical(_running[slot], work)) {
        _running.remove(slot);
        _runningTickets.remove(slot);
      }
    }
  }

  Future<Map<String, dynamic>> _pay(
    String slot,
    String owner,
    String orderId,
    List<String> ids,
    String password,
  ) async {
    final session = api.sessionVersion;
    var current = _attempts[slot];
    final recovered = await recover(orderId);
    if (recovered != null) {
      return recovered;
    }
    if (session != api.sessionVersion || owner != _owner) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    if (current?.readOnly == true) {
      throw const ApiError(
        'No se pudo recuperar el pago conocido. Actualiza el historial.',
      );
    }
    if (current != null && current.submitted) {
      try {
        return await _query(current);
      } on ApiError catch (error) {
        if (error.status != 404) {
          rethrow;
        }
      }
      if (current.authorization != null) {
        return _send(current);
      }
    }
    final order = await api.order(orderId);
    if (order['status'] != 'RESERVED' ||
        !DateTime.parse(order['expiresAt'] as String).isAfter(DateTime.now())) {
      throw const ApiError(
        'La reserva ya no está disponible. Actualiza el pedido.',
      );
    }
    final tickets = await Future.wait(ids.map(api.bankTicket));
    if (tickets.any((ticket) => !ticketAvailable(ticket))) {
      throw const ApiError(
        'Algún ticket ya no está disponible. Actualiza la lista.',
      );
    }
    final total = tickets.fold<int>(
      0,
      (sum, ticket) => sum + (ticket['ticket']['payload']['valueCents'] as int),
    );
    if (total != order['totalCents']) {
      throw const ApiError(
        'Los tickets deben sumar exactamente el total del pedido.',
      );
    }
    if (_owner != owner || session != api.sessionVersion) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    current ??= PaymentAttempt(_uuid(), orderId, owner, ids);
    _attempts[slot] = current;
    final authorization = await api.authorizePayment(
      current.id,
      orderId,
      current.ticketIds,
      password,
    );
    if (_owner != owner || session != api.sessionVersion) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    current.authorization = authorization;
    return _send(current);
  }

  Future<Map<String, dynamic>> _send(PaymentAttempt current) async {
    if (current.readOnly) {
      throw const ApiError('El pago recuperado sólo admite consulta.');
    }
    if (_owner != current.ownerId) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    current.submitted = true;
    try {
      final result = await api.createPayment(current.authorization!);
      current.result = result;
      return result;
    } on ApiError catch (error) {
      // A definitive invalid/expired authorization may be renewed with the
      // SAME payment id and ticket set. Network errors retain the signed body.
      if (error.status == 400) {
        current.authorization = null;
      }
      rethrow;
    }
  }

  Future<Map<String, dynamic>> _query(PaymentAttempt current) async {
    if (_owner != current.ownerId) {
      throw const ApiError('La sesión cambió.', status: 401);
    }
    final result = await api.payment(current.id);
    current.result = result;
    return result;
  }

  Future<Map<String, dynamic>> check(String orderId) async {
    final current = attempt(orderId);
    if (current == null) {
      throw const ApiError('No hay un pago guardado en esta sesión.');
    }
    return _query(current);
  }

  Future<Map<String, dynamic>> retry(String orderId) async {
    final slot = '$_owner/$orderId', current = attempt(orderId);
    if (current == null || !current.submitted) {
      throw const ApiError('Confirma el pago con tu contraseña.');
    }
    final running = _running[slot];
    if (running != null) {
      return running;
    }
    final work = _retry(current);
    _runningTickets[slot] = current.ticketIds.join(',');
    _running[slot] = work;
    try {
      return await work;
    } finally {
      if (identical(_running[slot], work)) {
        _running.remove(slot);
        _runningTickets.remove(slot);
      }
    }
  }

  Future<Map<String, dynamic>> _retry(PaymentAttempt current) async {
    try {
      return await _query(current);
    } on ApiError catch (error) {
      if (error.status != 404) {
        rethrow;
      }
    }
    if (current.readOnly) {
      throw const ApiError(
        'El pago recuperado no está disponible. Vuelve a consultar; no se reenviará.',
      );
    }
    if (current.authorization == null) {
      throw const ApiError(
        'Vuelve a confirmar con contraseña para renovar la autorización del mismo pago.',
      );
    }
    return _send(current);
  }

  static String _uuid() {
    final random = Random.secure();
    final bytes = List.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    final value = bytes.map((v) => v.toRadixString(16).padLeft(2, '0')).join();
    return '${value.substring(0, 8)}-${value.substring(8, 12)}-${value.substring(12, 16)}-${value.substring(16, 20)}-${value.substring(20)}';
  }
}
