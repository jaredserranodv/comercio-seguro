import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:comercio_seguro/health/connection_screen.dart';

void main() {
  testWidgets('muestra resultado, evita doble consulta y permite reintentar', (
    tester,
  ) async {
    var pending = Completer<bool>();
    var calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: ConnectionScreen(
          check: () {
            calls++;
            return pending.future;
          },
        ),
      ),
    );
    final button = find.byType(FilledButton);
    await tester.tap(button);
    await tester.pump();
    expect(find.text('Comprobando conexión…'), findsOneWidget);
    expect(tester.widget<FilledButton>(button).onPressed, isNull);
    await tester.tap(button);
    expect(calls, 1);
    pending.complete(true);
    await tester.pumpAndSettle();
    expect(find.text('Conexión segura establecida'), findsOneWidget);
    pending = Completer<bool>();
    await tester.tap(button);
    pending.complete(false);
    await tester.pumpAndSettle();
    expect(find.text('No se pudo conectar de forma segura'), findsOneWidget);
    expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
  });
  testWidgets('maneja errores y no actualiza una pantalla cerrada', (
    tester,
  ) async {
    final pending = Completer<bool>();
    await tester.pumpWidget(
      MaterialApp(home: ConnectionScreen(check: () => pending.future)),
    );
    await tester.tap(find.byType(FilledButton));
    await tester.pumpWidget(const SizedBox());
    pending.completeError(Exception('sin conexión'));
    await tester.pump();
    expect(tester.takeException(), isNull);
  });
}
