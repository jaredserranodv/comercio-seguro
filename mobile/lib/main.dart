import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api.dart';
import 'shop_app.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ComercioApp());
}

class ComercioApp extends StatefulWidget {
  const ComercioApp({super.key});
  @override
  State<ComercioApp> createState() => _ComercioAppState();
}

class _ComercioAppState extends State<ComercioApp> {
  late final Future<ShopApi> api = configure();
  Future<ShopApi> configure() async {
    const configured = String.fromEnvironment('API_BASE_URL');
    if (!kDebugMode && configured.isEmpty) {
      throw const ApiError('Falta configurar la conexión.');
    }
    final security = SecurityContext(withTrustedRoots: true);
    if (kDebugMode) {
      final ca = await rootBundle.load('assets/certs/dev-ca.pem');
      security.setTrustedCertificatesBytes(
        ca.buffer.asUint8List(ca.offsetInBytes, ca.lengthInBytes),
      );
    }
    return ShopApi(
      Uri.parse(configured.isEmpty ? 'https://localhost:18443' : configured),
      context: security,
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Comercio seguro',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF125E65)),
      scaffoldBackgroundColor: const Color(0xFFF5F8F7),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
    ),
    home: FutureBuilder<ShopApi>(
      future: api,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const Scaffold(
            body: Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'No se pudo preparar la conexión segura. Revisa la configuración y reinicia la app.',
                ),
              ),
            ),
          );
        }
        if (!snapshot.hasData) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        return ShopHome(api: snapshot.data!);
      },
    ),
  );
}
