import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'payments.dart';
import 'payment_screen.dart';

class ReserveProduct extends StatefulWidget {
  const ReserveProduct({super.key, required this.api, required this.product});
  final ShopApi api;
  final Map<String, dynamic> product;
  @override
  State<ReserveProduct> createState() => _ReserveProductState();
}

class _ReserveProductState extends State<ReserveProduct> {
  int quantity = 1;
  bool busy = false;
  String? error;
  Map<String, dynamic>? order;
  String get id => widget.product['id'] as String;
  @override
  void initState() {
    super.initState();
    quantity = widget.api.pendingQuantity(id) ?? 1;
  }

  Future<void> reserve() async {
    if (busy) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = order ?? await widget.api.reserve(id, quantity);
      order = result;
      if (!mounted) {
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OrderScreen(api: widget.api, initial: result),
        ),
      );
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiError
              ? e.message
              : 'No se pudo confirmar la reserva. Reintenta sin cambiar la cantidad.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pending = widget.api.pendingQuantity(id) != null;
    final stock = widget.product['stock'] as int;
    final maxQuantity = stock < 10 ? stock : 10;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 24),
        const Text('Reserva por 4 minutos para iniciar tu pago.'),
        Row(
          children: [
            const Expanded(child: Text('Cantidad')),
            IconButton(
              tooltip: 'Quitar unidad',
              onPressed: busy || pending || order != null || quantity <= 1
                  ? null
                  : () => setState(() => quantity--),
              icon: const Icon(Icons.remove),
            ),
            Text('$quantity'),
            IconButton(
              tooltip: 'Agregar unidad',
              onPressed:
                  busy || pending || order != null || quantity >= maxQuantity
                  ? null
                  : () => setState(() => quantity++),
              icon: const Icon(Icons.add),
            ),
          ],
        ),
        if (pending)
          const Text(
            'Hay una solicitud sin confirmar. Reintenta para recuperar la misma reserva. No cierres la app hasta resolverla.',
          ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Text(error!, semanticsLabel: error),
          ),
        FilledButton(
          onPressed: busy || (stock == 0 && !pending && order == null)
              ? null
              : reserve,
          child: Text(
            busy
                ? 'Consultando…'
                : order != null
                ? 'Ver reserva'
                : pending
                ? 'Reintentar reserva'
                : 'Reservar producto',
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'El precio final y la disponibilidad se confirman en el servidor.',
        ),
      ],
    );
  }
}

class OrderScreen extends StatefulWidget {
  const OrderScreen({super.key, required this.api, required this.initial});
  final ShopApi api;
  final Map<String, dynamic> initial;
  @override
  State<OrderScreen> createState() => _OrderScreenState();
}

class _OrderScreenState extends State<OrderScreen> with WidgetsBindingObserver {
  late Map<String, dynamic> order;
  Timer? timer;
  bool busy = false, expiryChecked = false;
  bool paymentChecked = false;
  String? error;
  int get remaining => DateTime.parse(
    order['expiresAt'] as String,
  ).difference(DateTime.now()).inSeconds.clamp(0, 86400);
  @override
  void initState() {
    super.initState();
    order = widget.initial;
    WidgetsBinding.instance.addObserver(this);
    timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) {
        return;
      }
      setState(() {});
      if (order['status'] == 'RESERVED' &&
          remaining == 0 &&
          !expiryChecked &&
          !busy) {
        expiryChecked = true;
        refresh();
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        refresh();
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      refresh();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> refresh({bool cancel = false}) async {
    if (busy) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
      paymentChecked = false;
    });
    try {
      final result = await widget.api.order(
        order['id'] as String,
        cancel: cancel,
      );
      await PaymentFlow.forApi(widget.api).recover(order['id'] as String);
      if (mounted) {
        setState(() {
          order = result;
          paymentChecked = true;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiError
              ? e.message
              : 'No se pudo consultar el pedido.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  Future<void> cancel() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('¿Cancelar la reserva?'),
        content: const Text(
          'Las unidades volverán a estar disponibles para otros compradores.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Conservar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sí, cancelar'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      await refresh(cancel: true);
    }
  }

  Future<void> openPayment() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PaymentScreen(api: widget.api, order: order),
      ),
    );
    if (mounted) {
      await refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final status = order['status'] as String;
    final paymentAttempt = PaymentFlow.forApi(
      widget.api,
    ).attempt(order['id'] as String);
    final label =
        {
          'RESERVED': 'Reservado',
          'CANCELLED': 'Cancelado',
          'EXPIRED': 'Vencido',
          'PAYMENT_PENDING': 'Pago en proceso',
          'PAID': 'Pagado',
        }[status] ??
        status;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Detalle del pedido'),
        actions: [
          IconButton(
            tooltip: 'Actualizar pedido',
            onPressed: busy ? null : refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(label, style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 12),
          SelectableText('Pedido: ${order['id']}'),
          if (status == 'RESERVED')
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(
                remaining > 0
                    ? 'Tiempo estimado restante: ${remaining ~/ 60}:${(remaining % 60).toString().padLeft(2, '0')}'
                    : 'Tiempo local agotado. Actualiza para confirmar el estado en el servidor.',
              ),
            ),
          if (status == 'PAYMENT_PENDING')
            const Text(
              'El pago está en proceso. La reserva no se libera por el contador.',
            ),
          const SizedBox(height: 16),
          for (final item in order['items'] as List)
            Card(
              child: ListTile(
                title: Text(item['name'] as String),
                subtitle: Text(
                  '${item['quantity']} × ${money(item['unitPriceCents'] as int)}',
                ),
                trailing: Text(money(item['lineTotalCents'] as int)),
              ),
            ),
          const SizedBox(height: 20),
          Text(
            'Total: ${money(order['totalCents'] as int)}',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const Text('Importe ficticio confirmado por el servidor'),
          if (error != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(error!),
            ),
          if (busy) const LinearProgressIndicator(),
          const SizedBox(height: 24),
          if (paymentAttempt != null || status == 'RESERVED')
            FilledButton(
              onPressed: busy || !paymentChecked ? null : openPayment,
              child: Text(
                paymentAttempt != null ? 'Ver pago' : 'Pagar con tickets',
              ),
            ),
          if (status == 'PAYMENT_PENDING' && paymentAttempt == null)
            const Text(
              'Este pedido tiene un pago en proceso. Actualiza para recuperar su estado.',
            ),
          if (status == 'RESERVED' && paymentAttempt?.submitted != true)
            OutlinedButton(
              onPressed: busy || !paymentChecked ? null : cancel,
              child: const Text('Cancelar reserva'),
            ),
        ],
      ),
    );
  }
}
