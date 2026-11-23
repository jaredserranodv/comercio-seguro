import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/health/health_client.dart';

void main() {
  late HttpServer server;
  late SecurityContext context;
  setUp(() async {
    context = SecurityContext()
      ..useCertificateChain('../infra/tls/generated/server.pem')
      ..usePrivateKey('../infra/tls/generated/server-key.pem');
    server = await HttpServer.bindSecure(
      InternetAddress.loopbackIPv4,
      0,
      context,
    );
  });
  tearDown(() async {
    await server.close(force: true);
  });

  HealthClient client({
    bool trusted = true,
    Duration timeout = const Duration(seconds: 2),
  }) {
    final trust = SecurityContext(withTrustedRoots: true);
    if (trusted) trust.setTrustedCertificates('../infra/tls/generated/ca.pem');
    return HealthClient(
      Uri.parse('https://127.0.0.1:${server.port}'),
      context: trust,
      timeout: timeout,
    );
  }

  for (final entry in <String, bool>{
    '{"status":"ok","service":"gateway"}': true,
    '{"status":"ok","service":"bank"}': false,
    '{"status":"down","service":"gateway"}': false,
    'not json': false,
    '[]': false,
  }.entries) {
    test('valida respuesta ${entry.key}', () async {
      server.listen((request) {
        expect(request.uri.path, '/health');
        request.response.write(entry.key);
        request.response.close();
      });
      expect(await client().check(), entry.value);
    });
  }
  test('rechaza error HTTP aunque el cuerpo sea válido', () async {
    server.listen((r) {
      r.response.statusCode = 503;
      r.response.write('{"status":"ok","service":"gateway"}');
      r.response.close();
    });
    expect(await client().check(), false);
  });
  test('rechaza certificado sin confianza', () async {
    server.listen((r) => r.response.close(), onError: (Object _) {});
    expect(await client(trusted: false).check(), false);
  });
  test('termina cuando el servidor no responde', () async {
    server.listen((r) {});
    expect(
      await client(timeout: const Duration(milliseconds: 100)).check(),
      false,
    );
  });
  test('falla sin red disponible', () async {
    final checker = client();
    await server.close(force: true);
    expect(await checker.check(), false);
  });
  test('no admite HTTP sin cifrado', () {
    expect(
      () => HealthClient(Uri.parse('http://localhost')),
      throwsArgumentError,
    );
  });
}
