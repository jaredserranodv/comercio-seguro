import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';
import 'package:comercio_seguro/payments.dart';

const ticketId = '11111111-1111-4111-8111-111111111111';
const orderId = '22222222-2222-4222-8222-222222222222';

class PaymentApi extends ShopApi {
  @override
  Future<Map<String, dynamic>?> paymentForOrder(String orderId) async => null;
  PaymentApi() : super(Uri.parse('https://localhost')) {
    user = {'id': 'buyer'};
  }
  int posts = 0, authorizations = 0, queries = 0;
  bool loseResponse = false, accepted = false, wrongPassword = false;
  bool invalidAuthorization = false, failBeforeAccept = false;
  final ids = <String>[];
  Completer<void>? gate;
  final ticket = <String, dynamic>{
    'status': 'AVAILABLE',
    'ticket': {
      'payload': {
        'id': ticketId,
        'valueCents': 5000,
        'expiresAt': DateTime.now()
            .add(const Duration(days: 1))
            .toIso8601String(),
      },
    },
  };
  @override
  Future<Map<String, dynamic>> order(String id, {bool cancel = false}) async =>
      {
        'id': orderId,
        'status': 'RESERVED',
        'totalCents': 5000,
        'expiresAt': DateTime.now()
            .add(const Duration(minutes: 4))
            .toIso8601String(),
      };
  @override
  Future<List<Map<String, dynamic>>> bankTickets(int offset) async =>
      offset == 0 ? [ticket] : [];
  @override
  Future<Map<String, dynamic>> bankTicket(String id) async => ticket;
  @override
  Future<Map<String, dynamic>> authorizePayment(
    String paymentId,
    String orderId,
    List<String> ticketIds,
    String password,
  ) async {
    authorizations++;
    if (wrongPassword) {
      throw const ApiError('Contraseña incorrecta', status: 401);
    }
    return {
      'payload': {'paymentId': paymentId},
      'signature': 'fake',
    };
  }

  @override
  Future<Map<String, dynamic>> createPayment(
    Map<String, dynamic> authorization,
  ) async {
    posts++;
    ids.add(authorization['payload']['paymentId'] as String);
    await gate?.future;
    if (failBeforeAccept) {
      throw const ApiError('Sin conexión');
    }
    if (invalidAuthorization) {
      throw const ApiError('Vencida', status: 400);
    }
    accepted = true;
    if (loseResponse) {
      throw const ApiError('Sin respuesta');
    }
    return {
      'id': ids.last,
      'orderId': orderId,
      'status': 'ADMITTING',
      'totalCents': 5000,
    };
  }

  @override
  Future<Map<String, dynamic>> payment(String id) async {
    queries++;
    if (!accepted) {
      throw const ApiError('No encontrado', status: 404);
    }
    return {
      'id': id,
      'orderId': orderId,
      'status': 'SUCCEEDED',
      'totalCents': 5000,
    };
  }
}

void main() {
  test(
    '404 tras fallo anterior reenvía la misma autorización sin cambiar UUID',
    () async {
      final api = PaymentApi()..failBeforeAccept = true;
      final flow = PaymentFlow.forApi(api);
      await expectLater(
        flow.pay(orderId, [ticketId], 'password'),
        throwsA(isA<ApiError>()),
      );
      api.failBeforeAccept = false;
      await flow.retry(orderId);
      expect(api.queries, 1);
      expect(api.posts, 2);
      expect(api.ids.toSet().length, 1);
      expect(api.authorizations, 1);
    },
  );
  test(
    'autorización vencida se renueva conservando identificador y tickets',
    () async {
      final api = PaymentApi()..invalidAuthorization = true;
      final flow = PaymentFlow.forApi(api);
      await expectLater(
        flow.pay(orderId, [ticketId], 'password'),
        throwsA(isA<ApiError>()),
      );
      expect(flow.attempt(orderId)!.authorization, isNull);
      api.invalidAuthorization = false;
      await flow.pay(orderId, [ticketId], 'password');
      expect(api.authorizations, 2);
      expect(api.ids.toSet().length, 1);
      expect(api.queries, 1);
    },
  );
  test(
    'respuesta perdida consulta el mismo pago sin repetir POST ni pedir contraseña',
    () async {
      final api = PaymentApi()..loseResponse = true;
      final flow = PaymentFlow.forApi(api);
      await expectLater(
        flow.pay(orderId, [ticketId], 'password'),
        throwsA(isA<ApiError>()),
      );
      final attempt = flow.attempt(orderId)!;
      expect(attempt.submitted, true);
      final result = await flow.retry(orderId);
      expect(result['status'], 'SUCCEEDED');
      expect(api.posts, 1);
      expect(api.authorizations, 1);
      expect(result['id'], attempt.id);
    },
  );
  test(
    'doble confirmación comparte solicitud y bloquea cambio de tickets',
    () async {
      final api = PaymentApi()..gate = Completer<void>();
      final flow = PaymentFlow.forApi(api);
      final a = flow.pay(orderId, [ticketId], 'password');
      final b = flow.pay(orderId, [ticketId], 'password');
      await Future<void>.delayed(Duration.zero);
      expect(api.posts, 1);
      api.gate!.complete();
      await Future.wait([a, b]);
      await expectLater(
        flow.pay(orderId, ['other-ticket'], 'password'),
        throwsA(isA<ApiError>()),
      );
      expect(api.posts, 1);
    },
  );
  test(
    'suma incorrecta o ticket canjeado no llega a autorización ni pago',
    () async {
      final api = PaymentApi();
      (api.ticket['ticket']['payload'] as Map)['valueCents'] = 10000;
      final flow = PaymentFlow.forApi(api);
      await expectLater(
        flow.pay(orderId, [ticketId], 'password'),
        throwsA(isA<ApiError>()),
      );
      expect(api.authorizations, 0);
      api.ticket['status'] = 'REDEEMED';
      await expectLater(
        flow.pay(orderId, [ticketId], 'password'),
        throwsA(isA<ApiError>()),
      );
      expect(api.posts, 0);
    },
  );
  test(
    'contraseña incorrecta no envía pago y permite reautenticar la misma intención',
    () async {
      final api = PaymentApi()..wrongPassword = true;
      final flow = PaymentFlow.forApi(api);
      await expectLater(
        flow.pay(orderId, [ticketId], 'bad'),
        throwsA(isA<ApiError>()),
      );
      final id = flow.attempt(orderId)!.id;
      expect(api.posts, 0);
      api.wrongPassword = false;
      await flow.pay(orderId, [ticketId], 'correct');
      expect(api.ids.single, id);
    },
  );
  test('intentos de pago no se muestran a otro comprador', () async {
    final api = PaymentApi();
    final flow = PaymentFlow.forApi(api);
    await flow.pay(orderId, [ticketId], 'password');
    api.user = {'id': 'other'};
    expect(flow.attempt(orderId), isNull);
  });
}
