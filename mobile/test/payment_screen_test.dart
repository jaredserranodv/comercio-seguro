import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/payment_screen.dart';
import 'package:comercio_seguro/payments.dart';
import 'payments_test.dart' show PaymentApi, orderId, ticketId;

class PendingPaymentApi extends PaymentApi {
  @override
  Future<Map<String, dynamic>> payment(String id) async {
    queries++;
    return {
      'id': id,
      'orderId': orderId,
      'status': 'PAYING',
      'totalCents': 5000,
    };
  }
}

void main() {
  testWidgets(
    'suma exacta habilita contraseña y muestra pago en proceso sin declarar éxito',
    (tester) async {
      final api = PaymentApi();
      final order = await api.order(orderId);
      await tester.pumpWidget(
        MaterialApp(
          home: PaymentScreen(api: api, order: order),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Confirmar pago'),
            )
            .onPressed,
        isNull,
      );
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('payment-password')),
        'password',
      );
      await tester.pump();
      await tester.ensureVisible(find.text('Confirmar pago'));
      await tester.tap(find.text('Confirmar pago'));
      await tester.pumpAndSettle();
      expect(api.posts, 1);
      expect(find.text('Validando reserva'), findsOneWidget);
      expect(find.text('Compra confirmada'), findsNothing);
      await tester.pumpWidget(const SizedBox());
      final queries = api.queries;
      await tester.pump(const Duration(seconds: 10));
      expect(api.queries, queries);
    },
  );
  testWidgets(
    'volver del segundo plano respeta el límite de consultas automáticas',
    (tester) async {
      final api = PendingPaymentApi();
      await PaymentFlow.forApi(api).pay(orderId, [ticketId], 'password');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpWidget(
        MaterialApp(
          home: PaymentScreen(api: api, order: await api.order(orderId)),
        ),
      );
      await tester.pumpAndSettle();
      for (var n = 0; n < 25; n++) {
        // Direct binding calls do not synthesize the intermediate states.
        // Follow the Android lifecycle in both directions.
        for (final state in [
          AppLifecycleState.inactive,
          AppLifecycleState.hidden,
          AppLifecycleState.paused,
          AppLifecycleState.hidden,
          AppLifecycleState.inactive,
          AppLifecycleState.resumed,
        ]) {
          tester.binding.handleAppLifecycleStateChanged(state);
        }
        await tester.pumpAndSettle();
      }
      expect(api.queries, 20);
      await tester.pumpWidget(const SizedBox());
    },
  );
  testWidgets(
    'pantalla de recuperación sólo consulta el identificador existente',
    (tester) async {
      final api = PaymentApi()..accepted = true;
      await tester.pumpWidget(MaterialApp(home: PaymentLookupScreen(api: api)));
      await tester.enterText(find.byType(TextField), orderId);
      await tester.tap(find.text('Consultar pago'));
      await tester.pumpAndSettle();
      expect(find.text('Compra confirmada'), findsOneWidget);
      expect(api.posts, 0);
    },
  );
}
