import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

class ApiError implements Exception {
  const ApiError(this.message, {this.status});
  final String message;
  final int? status;
  @override
  String toString() => message;
}

class ShopApi {
  ShopApi(
    this.endpoint, {
    this.context,
    this.timeout = const Duration(seconds: 10),
  }) {
    if (endpoint.scheme != 'https' ||
        endpoint.host.isEmpty ||
        endpoint.userInfo.isNotEmpty ||
        endpoint.hasQuery ||
        endpoint.hasFragment) {
      throw ArgumentError('Se requiere un gateway HTTPS.');
    }
  }
  final Uri endpoint;
  final SecurityContext? context;
  final Duration timeout;
  String? _refresh;
  String? _access;
  int _generation = 0;
  Future<void>? _renewal;
  final _pending = <String, Map<String, dynamic>>{};
  final _inFlight = <String, Future<Map<String, dynamic>>>{};
  final _orders = <String, Map<String, dynamic>>{};
  Map<String, dynamic>? user;
  int get sessionVersion => _generation;

  String get _owner => user?['id'] as String? ?? '';
  List<Map<String, dynamic>> get recentOrders => _orders.entries
      .where((entry) => entry.key.startsWith('$_owner/'))
      .map((entry) => entry.value)
      .toList()
      .reversed
      .toList();
  int? pendingQuantity(String productId) =>
      _pending['$_owner/$productId']?['quantity'] as int?;

  Future<dynamic> request(
    String method,
    String path, {
    Object? body,
    String? token,
    String? idempotencyKey,
  }) async {
    final client = HttpClient(context: context)..connectionTimeout = timeout;
    try {
      return await (() async {
        final req = await client.openUrl(method, endpoint.resolve(path));
        req.followRedirects = false;
        req.headers.set(HttpHeaders.acceptHeader, 'application/json');
        if (idempotencyKey != null) {
          req.headers.set('Idempotency-Key', idempotencyKey);
        }
        if (token != null) {
          req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
        }
        if (body != null) {
          req.headers.contentType = ContentType.json;
          req.write(jsonEncode(body));
        }
        final res = await req.close();
        if (res.statusCode < 200 || res.statusCode >= 300) {
          throw ApiError(switch (res.statusCode) {
            400 => 'Revisa los datos ingresados.',
            401 => 'Credenciales incorrectas o sesión vencida.',
            404 => 'El recurso no existe o no pertenece a tu cuenta.',
            409 =>
              path == '/auth/register'
                  ? 'El correo ya está registrado.'
                  : 'No se pudo completar: stock insuficiente o estado incompatible. Actualiza los datos.',
            429 => 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
            _ => 'El servicio no está disponible. Inténtalo de nuevo.',
          }, status: res.statusCode);
        }
        if (res.statusCode == 204) {
          return null;
        }
        final bytes = <int>[];
        await for (final chunk in res) {
          if (bytes.length + chunk.length > 262144) {
            throw const ApiError('Respuesta inválida del servidor.');
          }
          bytes.addAll(chunk);
        }
        return jsonDecode(utf8.decode(bytes));
      })().timeout(timeout);
    } on ApiError {
      rethrow;
    } on Exception {
      throw const ApiError(
        'No se pudo conectar de forma segura. Revisa la conexión e inténtalo de nuevo.',
      );
    } finally {
      client.close(force: true);
    }
  }

  Future<void> register(String name, String email, String password) async {
    await request(
      'POST',
      '/auth/register',
      body: {
        'name': name.trim(),
        'email': email.trim().toLowerCase(),
        'password': password,
      },
    );
  }

  Future<void> login(String email, String password) async {
    final generation = ++_generation;
    _renewal = null;
    _access = null;
    _refresh = null;
    user = null;
    final result =
        await request(
              'POST',
              '/auth/login',
              body: {'email': email.trim().toLowerCase(), 'password': password},
            )
            as Map<String, dynamic>;
    final access = result['accessToken'] as String,
        refresh = result['refreshToken'] as String;
    final profile =
        await request('GET', '/auth/me', token: access) as Map<String, dynamic>;
    if (generation != _generation) {
      throw const ApiError('Sesión cerrada.', status: 401);
    }
    _access = access;
    _refresh = refresh;
    user = profile;
  }

  Future<void> logout() async {
    _generation++;
    _renewal = null;
    final refresh = _refresh;
    _refresh = null;
    _access = null;
    user = null;
    if (refresh != null) {
      await request('POST', '/auth/logout', body: {'refreshToken': refresh});
    }
  }

  Future<void> _renew() async {
    final generation = _generation;
    try {
      final refresh = _refresh;
      if (refresh == null) {
        throw const ApiError('Inicia sesión nuevamente.', status: 401);
      }
      final result =
          await request(
                'POST',
                '/auth/refresh',
                body: {'refreshToken': refresh},
              )
              as Map<String, dynamic>;
      if (generation != _generation) {
        throw const ApiError('Sesión cerrada.', status: 401);
      }
      _access = result['accessToken'] as String;
      _refresh = result['refreshToken'] as String;
    } catch (_) {
      if (generation == _generation) {
        _access = null;
        _refresh = null;
      }
      throw const ApiError(
        'Vuelve al catálogo, cierra sesión e ingresa nuevamente. La reserva pendiente se conserva mientras la app siga abierta.',
        status: 401,
      );
    }
  }

  Future<Map<String, dynamic>> _authorized(
    String method,
    String path, {
    Object? body,
    String? key,
    bool renewOnUnauthorized = true,
  }) async {
    final generation = _generation, access = _access;
    if (access == null) {
      throw const ApiError(
        'Cierra sesión desde el catálogo e ingresa nuevamente.',
        status: 401,
      );
    }
    dynamic result;
    try {
      result = await request(
        method,
        path,
        token: access,
        body: body,
        idempotencyKey: key,
      );
    } on ApiError catch (error) {
      if (error.status != 401 ||
          generation != _generation ||
          !renewOnUnauthorized) {
        rethrow;
      }
      if (_access == access) {
        final renewal = _renewal ??= _renew();
        try {
          await renewal;
        } finally {
          if (identical(_renewal, renewal)) {
            _renewal = null;
          }
        }
      }
      if (generation != _generation) {
        throw const ApiError('Sesión cerrada.', status: 401);
      }
      result = await request(
        method,
        path,
        token: _access,
        body: body,
        idempotencyKey: key,
      );
    }
    if (generation != _generation) {
      throw const ApiError('Sesión cerrada.', status: 401);
    }
    return result as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> reserve(String productId, int quantity) async {
    if (_owner.isEmpty) {
      throw const ApiError('Inicia sesión para reservar.', status: 401);
    }
    if (quantity < 1 || quantity > 10) {
      throw const ApiError('Elige de 1 a 10 unidades.');
    }
    final owner = _owner, slot = '$_owner/$productId';
    final draft = _pending.putIfAbsent(
      slot,
      () => {'quantity': quantity, 'key': _uuid()},
    );
    if (draft['quantity'] != quantity) {
      throw const ApiError(
        'Resuelve primero la reserva pendiente con su cantidad original.',
      );
    }
    final existing = _inFlight[slot];
    if (existing != null) {
      return existing;
    }
    final work = _submitReservation(slot, owner, productId, draft);
    _inFlight[slot] = work;
    try {
      return await work;
    } finally {
      if (identical(_inFlight[slot], work)) {
        _inFlight.remove(slot);
      }
    }
  }

  Future<Map<String, dynamic>> _submitReservation(
    String slot,
    String owner,
    String productId,
    Map<String, dynamic> draft,
  ) async {
    try {
      final order = await _authorized(
        'POST',
        '/orders',
        key: draft['key'] as String,
        body: {
          'items': [
            {'productId': productId, 'quantity': draft['quantity']},
          ],
        },
      );
      if (identical(_pending[slot], draft)) {
        _pending.remove(slot);
      }
      _orders['$owner/${order['id']}'] = order;
      return order;
    } on ApiError catch (error) {
      if ((error.status == 400 || error.status == 409) &&
          identical(_pending[slot], draft)) {
        _pending.remove(slot);
      }
      rethrow;
    }
  }

  Future<Map<String, dynamic>> order(String id, {bool cancel = false}) async {
    final owner = _owner;
    final result = await _authorized(
      cancel ? 'POST' : 'GET',
      '/orders/${Uri.encodeComponent(id)}${cancel ? '/cancel' : ''}',
    );
    _orders['$owner/$id'] = result;
    return result;
  }

  Future<List<Map<String, dynamic>>> orderHistory(int offset) async {
    final result = await _authorized('GET', '/orders?limit=20&offset=$offset');
    return (result['items'] as List).cast<Map<String, dynamic>>();
  }

  Future<Map<String, dynamic>?> paymentForOrder(String orderId) async {
    try {
      return await _authorized(
        'GET',
        '/payments/by-order/${Uri.encodeComponent(orderId)}',
      );
    } on ApiError catch (error) {
      if (error.status == 404) {
        return null;
      }
      rethrow;
    }
  }

  static String _uuid() {
    final random = Random.secure();
    final bytes = List.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  Future<List<Map<String, dynamic>>> bankTickets(int offset) async {
    final result = await _authorized(
      'GET',
      '/bank/tickets?limit=20&offset=$offset',
    );
    return (result['items'] as List).cast<Map<String, dynamic>>();
  }

  Future<Map<String, dynamic>> bankTicket(String id) =>
      _authorized('GET', '/bank/tickets/${Uri.encodeComponent(id)}');

  Future<Map<String, dynamic>> authorizePayment(
    String paymentId,
    String orderId,
    List<String> ticketIds,
    String password,
  ) async {
    // Renew the session separately: a wrong password is also a 401 and must not
    // cause the password submission to be repeated automatically.
    await _authorized('GET', '/auth/me');
    return _authorized(
      'POST',
      '/auth/payment-authorization',
      renewOnUnauthorized: false,
      body: {
        'paymentId': paymentId,
        'orderId': orderId,
        'ticketIds': ticketIds,
        'password': password,
      },
    );
  }

  Future<Map<String, dynamic>> createPayment(
    Map<String, dynamic> authorization,
  ) => _authorized('POST', '/payments', body: {'authorization': authorization});

  Future<Map<String, dynamic>> payment(String id) =>
      _authorized('GET', '/payments/${Uri.encodeComponent(id)}');

  Future<List<Map<String, dynamic>>> products(int offset) async {
    final result =
        await request('GET', '/products?limit=20&offset=$offset')
            as Map<String, dynamic>;
    return (result['items'] as List).cast<Map<String, dynamic>>();
  }

  Future<Map<String, dynamic>> product(String id) async =>
      await request('GET', '/products/${Uri.encodeComponent(id)}')
          as Map<String, dynamic>;

  /// Para las tarjetas de seguridad: igual que [request], pero nunca lanza por un status
  /// de rechazo real (401/409/429); siempre devuelve el status y el cuerpo reales.
  Future<({int status, dynamic body})> rawRequest(
    String method,
    String path, {
    Object? body,
    String? token,
  }) async {
    final client = HttpClient(context: context)..connectionTimeout = timeout;
    try {
      return await (() async {
        final req = await client.openUrl(method, endpoint.resolve(path));
        req.followRedirects = false;
        req.headers.set(HttpHeaders.acceptHeader, 'application/json');
        if (token != null) {
          req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
        }
        if (body != null) {
          req.headers.contentType = ContentType.json;
          req.write(jsonEncode(body));
        }
        final res = await req.close();
        final bytes = <int>[];
        await for (final chunk in res) {
          if (bytes.length + chunk.length > 262144) break;
          bytes.addAll(chunk);
        }
        dynamic parsed;
        try {
          parsed = bytes.isEmpty ? null : jsonDecode(utf8.decode(bytes));
        } catch (_) {}
        return (status: res.statusCode, body: parsed);
      })().timeout(timeout);
    } on Exception {
      throw const ApiError(
        'No se pudo conectar de forma segura. Revisa la conexión e inténtalo de nuevo.',
      );
    } finally {
      client.close(force: true);
    }
  }

  /// Usado por la tarjeta de seguridad del login para el ataque de fuerza bruta real.
  Future<({int status, dynamic body})> rawLoginAttempt(
    String email,
    String password,
  ) => rawRequest(
    'POST',
    '/auth/login',
    body: {'email': email.trim().toLowerCase(), 'password': password},
  );

  /// Usado por la tarjeta de seguridad del ticket: mismo endpoint real que ya expone
  /// la Wallet Web (/bank/tickets/verify-demo) para mostrar el rechazo real (doble gasto/firma rota).
  Future<({int status, dynamic body})> verifyTicketDemo(
    Map<String, dynamic> ticket,
  ) => rawRequest(
    'POST',
    '/bank/tickets/verify-demo',
    body: {'ticket': ticket},
    token: _access,
  );
}

String money(int cents) =>
    '\$${cents ~/ 100}.${(cents % 100).toString().padLeft(2, '0')} MXN';
