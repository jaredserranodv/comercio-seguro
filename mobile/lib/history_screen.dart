import 'package:flutter/material.dart';
import 'api.dart';
import 'order_screen.dart';
import 'payment_screen.dart';

class RecentOrdersScreen extends StatefulWidget {
  const RecentOrdersScreen({super.key, required this.api});
  final ShopApi api;
  @override
  State<RecentOrdersScreen> createState() => _RecentOrdersScreenState();
}

class _RecentOrdersScreenState extends State<RecentOrdersScreen> {
  List<Map<String, dynamic>> orders = [];
  bool busy = false;
  String? error;
  int offset = 0;
  @override
  void initState() {
    super.initState();
    load(0);
  }

  Future<void> load(int page) async {
    if (busy) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final rows = await widget.api.orderHistory(page);
      if (mounted) {
        setState(() {
          orders = rows;
          offset = page;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiError
              ? e.message
              : 'No se pudo cargar el historial.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  Future<void> open(String id) async {
    if (busy) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final detail = await widget.api.order(id);
      if (!mounted) {
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OrderScreen(api: widget.api, initial: detail),
        ),
      );
    } catch (e) {
      if (mounted) {
        setState(
          () =>
              error = e is ApiError ? e.message : 'No se pudo abrir el pedido.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
    if (mounted && error == null) {
      await load(offset);
    }
  }

  String statusLabel(String value) =>
      const {
        'RESERVED': 'Reservado',
        'EXPIRED': 'Vencido',
        'CANCELLED': 'Cancelado',
        'PAYMENT_PENDING': 'Pago en proceso',
        'PAID': 'Pagado',
      }[value] ??
      value;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Mis pedidos'),
      actions: [
        IconButton(
          tooltip: 'Actualizar historial',
          onPressed: busy ? null : () => load(0),
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Pedidos guardados en tu cuenta, del más reciente al más antiguo. Abre uno para consultar su detalle y pago.',
        ),
        TextButton(
          onPressed: busy
              ? null
              : () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => PaymentLookupScreen(api: widget.api),
                  ),
                ),
          child: const Text('Consultar pago por identificador'),
        ),
        if (busy) const LinearProgressIndicator(),
        if (error != null) ...[
          Text(error!),
          TextButton(
            onPressed: busy ? null : () => load(offset),
            child: const Text('Reintentar historial'),
          ),
        ],
        if (!busy && error == null && orders.isEmpty)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Text('No hay pedidos en esta página.'),
          ),
        for (final order in orders)
          Card(
            child: ListTile(
              title: Text(money(order['totalCents'] as int)),
              subtitle: Text(
                '${order['id']}\n${DateTime.parse(order['createdAt'] as String).toLocal()}\n${statusLabel(order['status'] as String)}',
              ),
              isThreeLine: true,
              trailing: const Icon(Icons.chevron_right),
              onTap: busy ? null : () => open(order['id'] as String),
            ),
          ),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(
              onPressed: busy || offset == 0 ? null : () => load(offset - 20),
              child: const Text('Anterior'),
            ),
            Text('Página ${offset ~/ 20 + 1}'),
            TextButton(
              onPressed: busy || orders.length < 20 || offset >= 10000
                  ? null
                  : () => load(offset + 20),
              child: const Text('Siguiente'),
            ),
          ],
        ),
      ],
    ),
  );
}
