import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';

class AuthPaymentApi extends ShopApi {
  AuthPaymentApi() : super(Uri.parse('https://localhost'));
  int authorizationCalls = 0, refreshCalls = 0;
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
      return {'id': 'buyer'};
    }
    if (path == '/auth/refresh') {
      refreshCalls++;
      return {'accessToken': 'b', 'refreshToken': 's'};
    }
    if (path == '/auth/payment-authorization') {
      authorizationCalls++;
      expect((body as Map).keys.toSet(), {
        'paymentId',
        'orderId',
        'ticketIds',
        'password',
      });
      throw const ApiError('Contraseña incorrecta', status: 401);
    }
    throw StateError('Ruta inesperada');
  }
}

void main() {
  test(
    '401 por contraseña no renueva sesión ni repite la contraseña automáticamente',
    () async {
      final api = AuthPaymentApi();
      await api.login('a@b.test', 'password');
      await expectLater(
        api.authorizePayment('payment', 'order', ['ticket'], 'incorrecta'),
        throwsA(isA<ApiError>()),
      );
      expect(api.authorizationCalls, 1);
      expect(api.refreshCalls, 0);
    },
  );
}
