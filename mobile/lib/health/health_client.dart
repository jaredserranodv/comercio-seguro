import 'dart:async';
import 'dart:convert';
import 'dart:io';

class HealthClient {
  HealthClient(
    this.endpoint, {
    this.context,
    this.timeout = const Duration(seconds: 8),
  }) {
    if (endpoint.scheme != 'https' ||
        endpoint.host.isEmpty ||
        endpoint.userInfo.isNotEmpty) {
      throw ArgumentError('Se requiere HTTPS sin credenciales.');
    }
  }
  final Uri endpoint;
  final SecurityContext? context;
  final Duration timeout;
  Future<bool> check() async {
    final client = HttpClient(context: context)..connectionTimeout = timeout;
    try {
      return await (() async {
        final request = await client.getUrl(endpoint.resolve('/health'));
        request.followRedirects = false;
        final response = await request.close();
        if (response.statusCode != HttpStatus.ok) return false;
        final bytes = <int>[];
        await for (final chunk in response) {
          if (bytes.length + chunk.length > 4096) return false;
          bytes.addAll(chunk);
        }
        final body = jsonDecode(utf8.decode(bytes));
        return body is Map<String, dynamic> &&
            body.length == 2 &&
            body['status'] == 'ok' &&
            body['service'] == 'gateway';
      })().timeout(timeout);
    } on Exception {
      return false;
    } finally {
      client.close(force: true);
    }
  }
}
