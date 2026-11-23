import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/api.dart';
import 'package:comercio_seguro/shop_app.dart';

class FakeApi extends ShopApi {
  FakeApi() : super(Uri.parse('https://localhost'));
  int logins = 0;
  Completer<void>? pending;
  bool failLogout = false;
  @override
  Future<void> login(String email, String password) async {
    logins++;
    await pending?.future;
    user = {'name': 'Ana'};
  }

  @override
  Future<void> register(String name, String email, String password) async {}
  @override
  Future<void> logout() async {
    user = null;
    if (failLogout) throw const ApiError('sin red');
  }

  @override
  Future<List<Map<String, dynamic>>> products(int offset) async => [
    {'id': 'one', 'name': 'Teclado', 'priceCents': 50000, 'stock': 2},
  ];
  @override
  Future<Map<String, dynamic>> product(String id) async => {
    'id': id,
    'name': 'Teclado',
    'priceCents': 50000,
    'stock': 2,
    'description': 'Teclado de prueba',
  };
}

void main() {
  testWidgets('valida formulario y evita doble envío durante login', (
    tester,
  ) async {
    final api = FakeApi()..pending = Completer<void>();
    await tester.pumpWidget(MaterialApp(home: ShopHome(api: api)));
    await tester.tap(find.text('Iniciar sesión'));
    await tester.pump();
    expect(api.logins, 0);
    await tester.enterText(find.byType(TextFormField).at(0), 'ana@example.com');
    await tester.enterText(
      find.byType(TextFormField).at(1),
      'contraseña de prueba',
    );
    await tester.ensureVisible(find.text('Iniciar sesión'));
    await tester.tap(find.text('Iniciar sesión'));
    await tester.pump();
    expect(api.logins, 1);
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
    api.pending!.complete();
    await tester.pumpAndSettle();
    expect(find.text('Hola, Ana'), findsOneWidget);
    await tester.tap(find.text('Teclado'));
    await tester.pumpAndSettle();
    expect(find.text('Teclado de prueba'), findsOneWidget);
    expect(find.text('\$500.00 MXN'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    api.failLogout = true;
    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();
    expect(find.text('Hola, Ana'), findsNothing);
    expect(find.text('Iniciar sesión'), findsOneWidget);
  });
  testWidgets('registro confirma cuenta y limpia contraseña', (tester) async {
    await tester.pumpWidget(MaterialApp(home: ShopHome(api: FakeApi())));
    await tester.tap(find.text('Crear cuenta'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(0), 'Ana');
    await tester.enterText(find.byType(TextFormField).at(1), 'ana@example.com');
    await tester.enterText(
      find.byType(TextFormField).at(2),
      'contraseña de prueba',
    );
    await tester.ensureVisible(find.text('Crear mi cuenta'));
    await tester.tap(find.text('Crear mi cuenta'));
    await tester.pumpAndSettle();
    expect(
      find.text('Cuenta creada. Ya puedes iniciar sesión.'),
      findsOneWidget,
    );
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).last)
          .controller!
          .text,
      isEmpty,
    );
  });
}
