import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';
import 'package:comercio_seguro/history_screen.dart';
import 'package:comercio_seguro/payment_screen.dart';
import 'package:comercio_seguro/payments.dart';
import 'payments_test.dart' show PaymentApi, orderId, ticketId;

class HistoryApi extends PaymentApi {
  bool lookupFails = false;
  final pages = <int>[];
  final existing = <String, dynamic>{
    'id': 'saved-payment',
    'orderId': orderId,
    'status': 'SUCCEEDED',
    'totalCents': 5000,
  };
  @override
  Future<List<Map<String, dynamic>>> orderHistory(int offset) async {
    pages.add(offset);
    return [
      {
        'id': orderId,
        'status': 'PAID',
        'totalCents': 5000,
        'createdAt': '2026-11-22T12:00:00Z',
      },
    ];
  }

  @override
  Future<Map<String, dynamic>?> paymentForOrder(String id) async {
    if (lookupFails) {
      throw const ApiError('Servicio no disponible', status: 503);
    }
    return existing;
  }
}

void main() {
  test('reintento recuperado con 404 nunca reenvía el pago', () async {
    final api = HistoryApi();
    final flow = PaymentFlow.forApi(api);
    await flow.recover(orderId);
    await expectLater(flow.retry(orderId), throwsA(isA<ApiError>()));
    expect(api.posts, 0);
    expect(api.authorizations, 0);
    expect(api.queries, 1);
  });
  testWidgets('Mis pedidos descarga historial sin referencias de sesión', (
    tester,
  ) async {
    final api = HistoryApi();
    expect(api.recentOrders, isEmpty);
    await tester.pumpWidget(MaterialApp(home: RecentOrdersScreen(api: api)));
    await tester.pumpAndSettle();
    expect(find.text('Mis pedidos'), findsOneWidget);
    expect(find.textContaining(orderId), findsOneWidget);
    expect(api.pages, [0]);
  });
  testWidgets('pantalla recupera pago por pedido sin formulario ni POST', (
    tester,
  ) async {
    final api = HistoryApi();
    await tester.pumpWidget(
      MaterialApp(
        home: PaymentScreen(api: api, order: await api.order(orderId)),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Compra confirmada'), findsOneWidget);
    expect(find.byKey(const Key('payment-password')), findsNothing);
    expect(api.posts, 0);
    expect(api.authorizations, 0);
    await tester.pumpWidget(const SizedBox());
  });
  test(
    'pago ya existente se recupera antes de autorizar una nueva intención',
    () async {
      final api = HistoryApi();
      final result = await PaymentFlow.forApi(
        api,
      ).pay(orderId, [ticketId], 'password');
      expect(result['id'], 'saved-payment');
      expect(api.posts, 0);
      expect(api.authorizations, 0);
    },
  );
  test('fallo al consultar pago existente no habilita otro pago', () async {
    final api = HistoryApi()..lookupFails = true;
    await expectLater(
      PaymentFlow.forApi(api).pay(orderId, [ticketId], 'password'),
      throwsA(isA<ApiError>()),
    );
    expect(api.posts, 0);
    expect(api.authorizations, 0);
  });
}
