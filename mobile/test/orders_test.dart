import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:comercio_seguro/api.dart';
import 'package:comercio_seguro/order_screen.dart';

class OrdersApi extends ShopApi {
  @override
  Future<Map<String, dynamic>?> paymentForOrder(String orderId) async => null;
  OrdersApi() : super(Uri.parse('https://localhost'));
  final keys = <String?>[];
  bool offline = true;
  Completer<Map<String, dynamic>>? response;
  int cancellations = 0;
  Map<String, dynamic> fixture = {
    'id': 'order-1',
    'status': 'RESERVED',
    'totalCents': 10000,
    'expiresAt': DateTime.now()
        .add(const Duration(minutes: 4))
        .toIso8601String(),
    'items': [
      {
        'name': 'Mouse',
        'quantity': 2,
        'unitPriceCents': 5000,
        'lineTotalCents': 10000,
      },
    ],
  };
  @override
  Future<dynamic> request(
    String method,
    String path, {
    Object? body,
    String? token,
    String? idempotencyKey,
  }) async {
    if (path == '/auth/login') {
      return {'accessToken': 'a', 'refreshToken': 'r'};
    }
    if (path == '/auth/me') {
      return {'id': 'buyer', 'name': 'Ana'};
    }
    if (path == '/orders') {
      keys.add(idempotencyKey);
      expect((body as Map).keys, ['items']);
      if (response != null) {
        return response!.future;
      }
      if (offline) {
        throw const ApiError('Sin respuesta');
      }
      return fixture;
    }
    if (path.endsWith('/cancel')) {
      cancellations++;
      fixture = {...fixture, 'status': 'CANCELLED'};
    }
    return fixture;
  }
}

void main() {
  test(
    'volver al producto durante una reserva comparte la solicitud en curso',
    () async {
      final api = OrdersApi()..response = Completer<Map<String, dynamic>>();
      await api.login('a@b.com', 'password');
      final first = api.reserve('product', 2);
      final second = api.reserve('product', 2);
      expect(api.keys.length, 1);
      api.response!.complete(api.fixture);
      expect((await first)['id'], (await second)['id']);
      expect(api.pendingQuantity('product'), isNull);
    },
  );
  test(
    'reserva incierta conserva clave y cantidad incluso al volver al producto',
    () async {
      final api = OrdersApi();
      await api.login('a@b.com', 'password');
      await expectLater(api.reserve('product', 2), throwsA(isA<ApiError>()));
      expect(api.pendingQuantity('product'), 2);
      await expectLater(api.reserve('product', 3), throwsA(isA<ApiError>()));
      api.offline = false;
      final order = await api.reserve('product', 2);
      expect(order['totalCents'], 10000);
      expect(api.keys.length, 2);
      expect(api.keys[0], api.keys[1]);
      expect(api.pendingQuantity('product'), isNull);
      expect(api.recentOrders.single['id'], 'order-1');
    },
  );
  testWidgets('detalle muestra total del servidor y cancelación confirmada', (
    tester,
  ) async {
    final api = OrdersApi();
    await api.login('a@b.com', 'password');
    await tester.pumpWidget(
      MaterialApp(
        home: OrderScreen(api: api, initial: api.fixture),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Total: \$100.00 MXN'), findsOneWidget);
    await tester.ensureVisible(find.text('Cancelar reserva'));
    await tester.tap(find.text('Cancelar reserva'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sí, cancelar'));
    await tester.pumpAndSettle();
    expect(api.cancellations, 1);
    expect(find.text('Cancelado'), findsOneWidget);
    expect(find.text('Cancelar reserva'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });
}
