import 'dart:convert';
import 'package:flutter/material.dart';
import 'api.dart';

/// Tarjeta real: Argon2id + límite de intentos reales del gateway, con ataque de fuerza bruta en vivo.
class LoginSecurityCard extends StatefulWidget {
  const LoginSecurityCard({super.key, required this.api, required this.email});
  final ShopApi api;
  final String email;
  @override
  State<LoginSecurityCard> createState() => _LoginSecurityCardState();
}

class _LoginSecurityCardState extends State<LoginSecurityCard> {
  bool expanded = false, busy = false;
  final log = <String>[];

  Future<void> attack() async {
    setState(() => busy = true);
    for (var i = 0; i < 8; i++) {
      final attempt = await widget.api.rawLoginAttempt(
        widget.email,
        'clave-incorrecta-$i',
      );
      if (!mounted) return;
      setState(
        () => log.add('#${i + 1} -> ${attempt.status} ${jsonEncode(attempt.body)}'),
      );
      if (attempt.status == 429) break;
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Control de seguridad: inicio de sesión',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Text(
            'Contraseña verificada con Argon2id (m=65536, t=3, p=1) para ${widget.email}. '
            'Límite real: 5 intentos/60s por correo, 10/60s por IP.',
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: () => setState(() => expanded = !expanded),
            child: const Text('¿Qué pasa si esto se ataca?'),
          ),
          if (expanded) ...[
            const SizedBox(height: 8),
            const Text(
              'Intentos reales de fuerza bruta contra tu propio correo, sin tocar tu sesión.',
            ),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: busy ? null : attack,
              child: const Text('Disparar intentos (hasta el bloqueo real)'),
            ),
            if (busy) const LinearProgressIndicator(),
            for (final line in log) SelectableText(line),
          ],
        ],
      ),
    ),
  );
}

/// Tarjeta real: firma RSA-PSS del ticket y canje atómico, con reenvío real (doble gasto) al Banco.
class TicketSecurityCard extends StatefulWidget {
  const TicketSecurityCard({super.key, required this.api, required this.ticket});
  final ShopApi api;
  final Map<String, dynamic> ticket;
  @override
  State<TicketSecurityCard> createState() => _TicketSecurityCardState();
}

class _TicketSecurityCardState extends State<TicketSecurityCard> {
  bool expanded = false, busy = false;
  String? result;

  Future<void> attack() async {
    setState(() {
      busy = true;
      result = null;
    });
    final response = await widget.api.verifyTicketDemo(widget.ticket);
    if (!mounted) return;
    setState(() {
      busy = false;
      result = '${response.status} ${jsonEncode(response.body)}';
    });
  }

  @override
  Widget build(BuildContext context) {
    final payload = widget.ticket['payload'] as Map;
    final signature = widget.ticket['signature'] as String;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Control de seguridad: canje del ticket usado (RSA-PSS)',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            SelectableText(
              'Ticket: ${payload['id']}\nValor: ${payload['valueCents']}\nFirma real: ${signature.substring(0, 32)}...',
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: () => setState(() => expanded = !expanded),
              child: const Text('¿Qué pasa si esto se ataca?'),
            ),
            if (expanded) ...[
              const SizedBox(height: 8),
              const Text(
                'Reenvía este mismo ticket, ya canjeado por la compra real, al Banco (doble gasto real).',
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: busy ? null : attack,
                child: const Text('Reenviar al Banco'),
              ),
              if (busy) const LinearProgressIndicator(),
              if (result != null) SelectableText(result!),
            ],
          ],
        ),
      ),
    );
  }
}
