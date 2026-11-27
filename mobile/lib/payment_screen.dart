import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'payments.dart';
import 'security_cards.dart';

class PaymentScreen extends StatefulWidget {
  const PaymentScreen({super.key, required this.api, required this.order});
  final ShopApi api;
  final Map<String, dynamic> order;
  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen>
    with WidgetsBindingObserver {
  late final PaymentFlow flow;
  late Map<String, dynamic> order;
  final password = TextEditingController();
  final selected = <String, int>{};
  List<Map<String, dynamic>> tickets = [];
  Map<String, dynamic>? result;
  String? error;
  bool busy = false, ready = false, foreground = true;
  int offset = 0, polls = 0;
  Timer? timer;
  String get orderId => widget.order['id'] as String;
  PaymentAttempt? get attempt => flow.attempt(orderId);
  bool get terminal => terminalPayments.contains(result?['status']);
  bool get locked => attempt != null;
  int get selectedTotal => selected.values.fold(0, (a, b) => a + b);
  Map<String, dynamic>? get usedTicket {
    final ids = attempt?.ticketIds ?? selected.keys.toList();
    if (ids.isEmpty) return null;
    for (final row in tickets) {
      if (row['ticket']['payload']['id'] == ids.first) {
        return row['ticket'] as Map<String, dynamic>;
      }
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    order = widget.order;
    flow = PaymentFlow.forApi(widget.api);
    result = attempt?.result;
    WidgetsBinding.instance.addObserver(this);
    run(() async {
      final recovered = await flow.recover(orderId);
      if (!mounted) {
        return;
      }
      if (recovered != null) {
        result = recovered;
      } else if (attempt?.submitted == true) {
        polls++;
        result = await flow.check(orderId);
      } else {
        await fetchTickets(0);
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    foreground = state == AppLifecycleState.resumed;
    timer?.cancel();
    if (foreground && result != null && !terminal) {
      automaticCheck();
    }
  }

  void automaticCheck() {
    if (!mounted ||
        !foreground ||
        busy ||
        error != null ||
        terminal ||
        polls >= 20) {
      return;
    }
    polls++;
    run(() async {
      result = await flow.check(orderId);
    });
  }

  void schedule() {
    timer?.cancel();
    if (!mounted ||
        !foreground ||
        error != null ||
        result == null ||
        terminal ||
        polls >= 20) {
      return;
    }
    timer = Timer(const Duration(seconds: 3), automaticCheck);
  }

  Future<void> run(Future<void> Function() work) async {
    if (busy) {
      return;
    }
    timer?.cancel();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await work();
    } catch (e) {
      if (mounted) {
        error = e is ApiError
            ? e.message
            : 'No se pudo confirmar la respuesta. Consulta el mismo pago.';
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
        schedule();
      }
    }
  }

  Future<void> loadTickets(int page) => run(() async {
    final recovered = await flow.recover(orderId);
    if (recovered != null) {
      result = recovered;
      return;
    }
    await fetchTickets(page);
  });

  Future<void> fetchTickets(int page) async {
    final fresh = await widget.api.order(orderId);
    final rows = await widget.api.bankTickets(page);
    if (!mounted) {
      return;
    }
    order = fresh;
    offset = page;
    tickets = rows;
    ready = true;
    for (final row in rows) {
      final id = row['ticket']['payload']['id'] as String;
      if (!ticketAvailable(row)) {
        selected.remove(id);
      }
    }
  }

  Future<void> confirm() async {
    final secret = password.text;
    password.clear();
    FocusScope.of(context).unfocus();
    await run(() async {
      result = await flow.pay(
        orderId,
        attempt?.ticketIds ?? selected.keys.toList(),
        secret,
      );
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    password.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pending = attempt;
    final canAuthorize =
        result == null &&
        pending?.readOnly != true &&
        (pending == null ||
            !pending.submitted ||
            pending.authorization == null);
    final exact =
        locked || (selected.isNotEmpty && selectedTotal == order['totalCents']);
    return Scaffold(
      appBar: AppBar(title: const Text('Pagar con tickets')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            'Total del pedido: ${money(order['totalCents'] as int)}',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const Text(
            'Dinero ficticio · Los tickets deben cubrir el importe exacto.',
          ),
          if (pending != null) ...[
            const SizedBox(height: 16),
            SelectableText('Identificador de pago: ${pending.id}'),
            const Text(
              'Conserva este identificador. Permite consultar el resultado si cierras la app.',
            ),
          ],
          if (result != null) ...[
            const SizedBox(height: 24),
            PaymentResult(result: result!),
            if (usedTicket != null) ...[
              const SizedBox(height: 16),
              TicketSecurityCard(api: widget.api, ticket: usedTicket!),
            ],
          ],
          if (error != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Semantics(liveRegion: true, child: Text(error!)),
            ),
          if (busy) const LinearProgressIndicator(),
          if (pending?.submitted == true && !terminal) ...[
            const SizedBox(height: 16),
            FilledButton(
              onPressed: busy
                  ? null
                  : () => run(() async {
                      result = await flow.retry(orderId);
                    }),
              child: const Text('Consultar / reintentar el mismo pago'),
            ),
            const Text(
              'Un fallo de conexión no significa que la compra haya sido rechazada. No crees otro pedido para repetir este pago.',
            ),
            if (polls >= 20)
              const Text(
                'La consulta automática terminó. Puedes actualizar manualmente.',
              ),
          ],
          if (!locked) ...[
            const SizedBox(height: 20),
            Row(
              children: [
                const Expanded(child: Text('Tus tickets disponibles')),
                IconButton(
                  tooltip: 'Actualizar tickets',
                  onPressed: busy ? null : () => loadTickets(offset),
                  icon: const Icon(Icons.refresh),
                ),
              ],
            ),
            if (ready && tickets.where(ticketAvailable).isEmpty)
              const Text(
                'No hay tickets disponibles en esta página. Puedes adquirirlos en Wallet Web con la misma cuenta o revisar otra página.',
              ),
            for (final row in tickets.where(ticketAvailable))
              CheckboxListTile(
                title: Text(
                  money(row['ticket']['payload']['valueCents'] as int),
                ),
                subtitle: Text(
                  'Vence: ${DateTime.parse(row['ticket']['payload']['expiresAt'] as String).toLocal()}\n${row['ticket']['payload']['id']}',
                ),
                value: selected.containsKey(row['ticket']['payload']['id']),
                onChanged: busy
                    ? null
                    : (value) => setState(() {
                        final id = row['ticket']['payload']['id'] as String;
                        if (value == true) {
                          if (selected.length >= 20) {
                            error =
                                'Puedes seleccionar como máximo 20 tickets.';
                            return;
                          }
                          selected[id] =
                              row['ticket']['payload']['valueCents'] as int;
                        } else {
                          selected.remove(id);
                        }
                      }),
              ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                TextButton(
                  onPressed: busy || offset == 0
                      ? null
                      : () => loadTickets(offset - 20),
                  child: const Text('Anterior'),
                ),
                Text('Página ${offset ~/ 20 + 1}'),
                TextButton(
                  onPressed: busy || tickets.length < 20 || offset >= 10000
                      ? null
                      : () => loadTickets(offset + 20),
                  child: const Text('Siguiente'),
                ),
              ],
            ),
            Text(
              'Seleccionado: ${money(selectedTotal)} (${selected.length} tickets)',
            ),
          ] else if (result == null) ...[
            const SizedBox(height: 12),
            Text(
              '${pending!.ticketIds.length} tickets asignados a esta operación. La selección se conserva para reintentar.',
            ),
          ],
          if (canAuthorize) ...[
            const SizedBox(height: 20),
            TextField(
              key: const Key('payment-password'),
              controller: password,
              enabled: !busy,
              obscureText: true,
              autocorrect: false,
              enableSuggestions: false,
              decoration: const InputDecoration(
                labelText: 'Confirma tu contraseña',
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed:
                  busy ||
                      !exact ||
                      password.text.isEmpty ||
                      (!locked && (!ready || order['status'] != 'RESERVED'))
                  ? null
                  : confirm,
              child: const Text('Confirmar pago'),
            ),
          ],
        ],
      ),
    );
  }
}

class PaymentResult extends StatelessWidget {
  const PaymentResult({super.key, required this.result});
  final Map<String, dynamic> result;
  @override
  Widget build(BuildContext context) {
    final status = result['status'] as String;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              paymentLabel(status),
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            Text(money(result['totalCents'] as int)),
            SelectableText('Pedido: ${result['orderId']}'),
            if (status == 'COMPENSATED')
              const Text(
                'El importe regresó al saldo del Banco. Los tickets canjeados no vuelven a estar disponibles.',
              ),
            if (!terminalPayments.contains(status))
              const Text(
                'El servidor sigue procesando la operación. Cerrar esta pantalla no la cancela.',
              ),
          ],
        ),
      ),
    );
  }
}

class PaymentLookupScreen extends StatefulWidget {
  const PaymentLookupScreen({super.key, required this.api});
  final ShopApi api;
  @override
  State<PaymentLookupScreen> createState() => _PaymentLookupScreenState();
}

class _PaymentLookupScreenState extends State<PaymentLookupScreen> {
  final id = TextEditingController();
  bool busy = false;
  String? error;
  Map<String, dynamic>? result;
  @override
  void dispose() {
    id.dispose();
    super.dispose();
  }

  Future<void> lookup() async {
    if (busy) {
      return;
    }
    final value = id.text.trim().toLowerCase();
    if (!RegExp(
      r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    ).hasMatch(value)) {
      setState(() => error = 'Introduce el identificador completo del pago.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
      result = null;
    });
    try {
      final response = await widget.api.payment(value);
      if (mounted) {
        setState(() => result = response);
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiError
              ? e.message
              : 'No se pudo consultar el pago.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Consultar un pago')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text(
          'Usa el identificador que conservaste al pagar. Esta consulta no crea ni reenvía pagos; sólo muestra operaciones de tu cuenta.',
        ),
        const SizedBox(height: 16),
        TextField(
          controller: id,
          enabled: !busy,
          decoration: const InputDecoration(
            labelText: 'Identificador del pago',
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: busy ? null : lookup,
          child: const Text('Consultar pago'),
        ),
        if (busy) const LinearProgressIndicator(),
        if (error != null) Text(error!),
        if (result != null) PaymentResult(result: result!),
      ],
    ),
  );
}
