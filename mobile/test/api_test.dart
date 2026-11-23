import 'dart:io';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';

void main() {
  late HttpServer server;
  late ShopApi api;
  setUp(() async {
    final tls = SecurityContext()
      ..useCertificateChain('../infra/tls/generated/server.pem')
      ..usePrivateKey('../infra/tls/generated/server-key.pem');
    server = await HttpServer.bindSecure(InternetAddress.loopbackIPv4, 0, tls);
    api = ShopApi(
      Uri.parse('https://127.0.0.1:${server.port}'),
      context: SecurityContext()
        ..setTrustedCertificates('../infra/tls/generated/ca.pem'),
    );
  });
  tearDown(() async => server.close(force: true));
  test(
    'login verifica perfil y logout usa refresh sin poner tokens en URL',
    () async {
      server.listen((r) async {
        final body = await utf8.decoder.bind(r).join();
        expect(r.uri.query, isEmpty);
        if (r.uri.path == '/auth/login') {
          expect(jsonDecode(body)['email'], 'ana@example.com');
          r.response.write('{"accessToken":"access","refreshToken":"refresh"}');
        } else if (r.uri.path == '/auth/me') {
          expect(r.headers.value('authorization'), 'Bearer access');
          r.response.write('{"id":"one","name":"Ana"}');
        } else {
          expect(r.uri.path, '/auth/logout');
          expect(jsonDecode(body)['refreshToken'], 'refresh');
          r.response.statusCode = 204;
        }
        await r.response.close();
      });
      await api.login(' ANA@example.com ', 'secret');
      expect(api.user?['name'], 'Ana');
      await api.logout();
      expect(api.user, isNull);
    },
  );
  test('no sigue redirects ni muestra errores internos', () async {
    server.listen((r) {
      r.response.statusCode = 302;
      r.response.headers.set('location', 'https://example.com');
      r.response.write('secret password');
      r.response.close();
    });
    await expectLater(
      api.products(0),
      throwsA(
        isA<ApiError>().having(
          (e) => e.message,
          'mensaje',
          isNot(contains('secret')),
        ),
      ),
    );
  });
  test('HTTPS obligatorio y centavos exactos', () {
    expect(() => ShopApi(Uri.parse('http://localhost')), throwsArgumentError);
    expect(money(12345), '\$123.45 MXN');
  });
}
