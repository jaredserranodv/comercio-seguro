import 'package:flutter/material.dart';
import 'api.dart';
import 'order_screen.dart';
import 'history_screen.dart';
import 'security_cards.dart';

class ShopHome extends StatefulWidget {
  const ShopHome({super.key, required this.api});
  final ShopApi api;
  @override
  State<ShopHome> createState() => _ShopHomeState();
}

class _ShopHomeState extends State<ShopHome> {
  bool signedIn = false;
  @override
  Widget build(BuildContext context) => signedIn
      ? CatalogScreen(
          api: widget.api,
          onLogout: () => setState(() => signedIn = false),
        )
      : AccessScreen(
          api: widget.api,
          onLogin: () => setState(() => signedIn = true),
        );
}

class AccessScreen extends StatefulWidget {
  const AccessScreen({super.key, required this.api, required this.onLogin});
  final ShopApi api;
  final VoidCallback onLogin;
  @override
  State<AccessScreen> createState() => _AccessScreenState();
}

class _AccessScreenState extends State<AccessScreen> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController(),
      email = TextEditingController(),
      password = TextEditingController();
  bool register = false, busy = false, hidden = true;
  String? message;
  @override
  void dispose() {
    name.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      busy = true;
      message = null;
    });
    try {
      if (register) {
        await widget.api.register(name.text, email.text, password.text);
        if (!mounted) return;
        password.clear();
        setState(() {
          register = false;
          message = 'Cuenta creada. Ya puedes iniciar sesión.';
        });
      } else {
        await widget.api.login(email.text, password.text);
        if (mounted) {
          password.clear();
          widget.onLogin();
        }
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => message = e is ApiError
              ? e.message
              : 'No se pudo completar la solicitud.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Form(
              key: form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Icon(
                    Icons.shopping_bag_outlined,
                    size: 56,
                    color: Color(0xFF125E65),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Comercio seguro',
                    style: Theme.of(context).textTheme.headlineMedium,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Tu tienda de práctica\nTodas las operaciones usan dinero ficticio.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 28),
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(value: false, label: Text('Entrar')),
                      ButtonSegment(value: true, label: Text('Crear cuenta')),
                    ],
                    selected: {register},
                    onSelectionChanged: busy
                        ? null
                        : (v) => setState(() {
                            register = v.first;
                            message = null;
                            form.currentState?.reset();
                          }),
                  ),
                  const SizedBox(height: 24),
                  if (register) ...[
                    TextFormField(
                      controller: name,
                      enabled: !busy,
                      textCapitalization: TextCapitalization.words,
                      decoration: const InputDecoration(
                        labelText: 'Nombre',
                        prefixIcon: Icon(Icons.person_outline),
                      ),
                      validator: (v) =>
                          v == null ||
                              v.trim().isEmpty ||
                              v.trim().runes.length > 100
                          ? 'Escribe un nombre de hasta 100 caracteres.'
                          : null,
                    ),
                    const SizedBox(height: 16),
                  ],
                  TextFormField(
                    controller: email,
                    enabled: !busy,
                    keyboardType: TextInputType.emailAddress,
                    autocorrect: false,
                    decoration: const InputDecoration(
                      labelText: 'Correo electrónico',
                      prefixIcon: Icon(Icons.alternate_email),
                    ),
                    validator: (v) =>
                        v == null ||
                            !RegExp(
                              r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                            ).hasMatch(v.trim()) ||
                            v.trim().length > 254
                        ? 'Escribe un correo válido.'
                        : null,
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: password,
                    enabled: !busy,
                    obscureText: hidden,
                    autocorrect: false,
                    enableSuggestions: false,
                    onFieldSubmitted: (_) => submit(),
                    decoration: InputDecoration(
                      labelText: 'Contraseña',
                      helperText: register ? 'Entre 12 y 128 caracteres' : null,
                      prefixIcon: const Icon(Icons.lock_outline),
                      suffixIcon: IconButton(
                        tooltip: hidden
                            ? 'Mostrar contraseña'
                            : 'Ocultar contraseña',
                        onPressed: () => setState(() => hidden = !hidden),
                        icon: Icon(
                          hidden
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                        ),
                      ),
                    ),
                    validator: (v) =>
                        v == null || v.runes.length < 12 || v.runes.length > 128
                        ? 'Usa entre 12 y 128 caracteres.'
                        : null,
                  ),
                  if (message != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 16),
                      child: Semantics(
                        liveRegion: true,
                        child: Text(message!, key: const Key('access-message')),
                      ),
                    ),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: busy ? null : submit,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: busy
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Text(
                              register ? 'Crear mi cuenta' : 'Iniciar sesión',
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class CatalogScreen extends StatefulWidget {
  const CatalogScreen({super.key, required this.api, required this.onLogout});
  final ShopApi api;
  final VoidCallback onLogout;
  @override
  State<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends State<CatalogScreen> {
  late Future<List<Map<String, dynamic>>> products;
  int offset = 0;
  bool leaving = false;
  @override
  void initState() {
    super.initState();
    products = widget.api.products(0);
  }

  void load(int page) {
    setState(() {
      offset = page;
      products = widget.api.products(offset);
    });
  }

  Future<void> logout() async {
    if (leaving) return;
    setState(() => leaving = true);
    final messenger = ScaffoldMessenger.of(context);
    final revocation = widget.api.logout();
    widget.onLogout();
    try {
      await revocation;
    } catch (_) {
      if (messenger.mounted) {
        messenger.showSnackBar(
          const SnackBar(
            content: Text(
              'Sesión cerrada en este dispositivo. No se pudo confirmar el cierre en el servidor.',
            ),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Comercio seguro'),
      actions: [
        IconButton(
          tooltip: 'Mis pedidos',
          onPressed: leaving
              ? null
              : () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => RecentOrdersScreen(api: widget.api),
                  ),
                ),
          icon: const Icon(Icons.receipt_long_outlined),
        ),
        IconButton(
          tooltip: 'Actualizar catálogo',
          onPressed: leaving ? null : () => load(offset),
          icon: const Icon(Icons.refresh),
        ),
        IconButton(
          tooltip: 'Cerrar sesión',
          onPressed: leaving ? null : logout,
          icon: const Icon(Icons.logout),
        ),
      ],
    ),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: products,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return FailurePanel(
            message: 'No se pudo cargar el catálogo.',
            retry: () => load(offset),
          );
        }
        final items = snapshot.data!;
        return ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              'Hola, ${widget.api.user?['name'] ?? 'comprador'}',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            const Text('Explora el catálogo · Precios en dinero ficticio'),
            const SizedBox(height: 16),
            if (widget.api.user?['email'] is String)
              LoginSecurityCard(
                api: widget.api,
                email: widget.api.user!['email'] as String,
              ),
            const SizedBox(height: 20),
            if (items.isEmpty)
              const Padding(
                padding: EdgeInsets.all(32),
                child: Text('No hay productos en esta página.'),
              ),
            for (final product in items)
              Card(
                clipBehavior: Clip.antiAlias,
                child: ListTile(
                  contentPadding: const EdgeInsets.all(16),
                  leading: const Icon(Icons.inventory_2_outlined, size: 36),
                  title: Text(product['name'] as String),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(
                      '${money(product['priceCents'] as int)}\n${product['stock'] == 0 ? 'Agotado' : '${product['stock']} disponibles'}',
                    ),
                  ),
                  isThreeLine: true,
                  trailing: const Icon(Icons.chevron_right),
                  onTap: leaving
                      ? null
                      : () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => ProductScreen(
                              api: widget.api,
                              id: product['id'] as String,
                            ),
                          ),
                        ),
                ),
              ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                TextButton(
                  onPressed: offset == 0 ? null : () => load(offset - 20),
                  child: const Text('Anterior'),
                ),
                Text('Página ${offset ~/ 20 + 1}'),
                TextButton(
                  onPressed: items.length < 20 || offset >= 10000
                      ? null
                      : () => load(offset + 20),
                  child: const Text('Siguiente'),
                ),
              ],
            ),
          ],
        );
      },
    ),
  );
}

class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.api, required this.id});
  final ShopApi api;
  final String id;
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late Future<Map<String, dynamic>> product;
  @override
  void initState() {
    super.initState();
    product = widget.api.product(widget.id);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Detalle del producto')),
    body: FutureBuilder<Map<String, dynamic>>(
      future: product,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return FailurePanel(
            message: snapshot.error is ApiError
                ? (snapshot.error as ApiError).message
                : 'No se pudo cargar el producto.',
            retry: () =>
                setState(() => product = widget.api.product(widget.id)),
          );
        }
        final p = snapshot.data!;
        return ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Container(
              height: 180,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(24),
              ),
              child: const Icon(Icons.inventory_2_outlined, size: 80),
            ),
            const SizedBox(height: 24),
            Text(
              p['name'] as String,
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            const SizedBox(height: 12),
            Text(
              money(p['priceCents'] as int),
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const Text('Importe ficticio'),
            const SizedBox(height: 24),
            Text(p['description'] as String),
            const SizedBox(height: 20),
            Text(
              p['stock'] == 0
                  ? 'Producto agotado'
                  : '${p['stock']} unidades disponibles',
            ),
            ReserveProduct(api: widget.api, product: p),
          ],
        );
      },
    ),
  );
}

class FailurePanel extends StatelessWidget {
  const FailurePanel({super.key, required this.message, required this.retry});
  final String message;
  final VoidCallback retry;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.cloud_off_outlined, size: 44),
          const SizedBox(height: 16),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(onPressed: retry, child: const Text('Reintentar')),
        ],
      ),
    ),
  );
}
