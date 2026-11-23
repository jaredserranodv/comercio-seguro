import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';

class OfflineLogoutApi extends ShopApi {
  OfflineLogoutApi() : super(Uri.parse('https://localhost'));
  int logoutCalls = 0;
  @override
  Future<dynamic> request(
    String method,
    String path, {
    Object? body,
    String? token,
    String? idempotencyKey,
  }) async {
    if (path == '/auth/login') return {'accessToken': 'a', 'refreshToken': 'r'};
    if (path == '/auth/me') return {'name': 'Ana'};
    logoutCalls++;
    throw const ApiError('offline');
  }
}

void main() {
  test('salida borra sesión local aunque falle revocación remota', () async {
    final api = OfflineLogoutApi();
    await api.login('a@b.com', 'password');
    await expectLater(api.logout(), throwsA(isA<ApiError>()));
    expect(api.user, isNull);
    await api.logout();
    expect(api.logoutCalls, 1);
  });
}
