import 'package:flutter/material.dart';

class ConnectionScreen extends StatefulWidget {
  const ConnectionScreen({super.key, required this.check});
  final Future<bool> Function() check;
  @override
  State<ConnectionScreen> createState() => _ConnectionScreenState();
}

class _ConnectionScreenState extends State<ConnectionScreen> {
  bool _loading = false;
  bool? _connected;
  Future<void> _check() async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _connected = null;
    });
    var success = false;
    try {
      success = await widget.check();
    } on Exception {
      success = false;
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _connected = success;
    });
  }

  @override
  Widget build(BuildContext context) {
    final message = _loading
        ? 'Comprobando conexión…'
        : _connected == true
        ? 'Conexión segura establecida'
        : _connected == false
        ? 'No se pudo conectar de forma segura'
        : 'Comprueba la conexión con el servidor';
    return Scaffold(
      appBar: AppBar(title: const Text('Comercio seguro')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    _connected == true
                        ? Icons.verified_user
                        : Icons.shield_outlined,
                    size: 72,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  const SizedBox(height: 24),
                  Text(
                    'Tu conexión, protegida',
                    style: Theme.of(context).textTheme.headlineSmall,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  Semantics(
                    liveRegion: true,
                    child: Text(message, textAlign: TextAlign.center),
                  ),
                  const SizedBox(height: 24),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.only(bottom: 20),
                      child: CircularProgressIndicator(),
                    ),
                  FilledButton(
                    onPressed: _loading ? null : _check,
                    child: const Text('Comprobar conexión'),
                  ),
                  if (_connected == false)
                    const Padding(
                      padding: EdgeInsets.only(top: 16),
                      child: Text(
                        'Comprueba que el servidor esté activo y que el teléfono siga conectado por USB. Después, vuelve a intentarlo.',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  const SizedBox(height: 32),
                  const Text(
                    'Proyecto académico · Dinero ficticio',
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
