package org.mage.proxy;

/**
 * The proxy between the web client and one XMage server.
 * <p>
 * Usage:
 * <pre>
 * java -cp mage-proxy.jar:&lt;the release's mage-client/lib/*&gt; org.mage.proxy.Main
 *      [--host beta.xmage.today] [--port 17171] [--wsPort 8787] [--bind 127.0.0.1]
 *      [--allowedOrigins https://…] [--graceSecs 180] [--maxSessions 0] [--serverConfig mage-server/config/config.xml]
 * </pre>
 * The proxy is built against the jars of the server's release, so it talks to servers of that release only.
 */
public class Main {

    public static void main(String[] args) throws Exception {
        Config config = Config.parse(args);
        DeserializationFilter.install(config.isDeserializationFilterEnforced());
        // card search, card names for draft packs and decks, built on the first start
        DeckValidation.ensureCardDatabaseAsync();
        if (!config.getServerConfig().isEmpty()) {
            int formats = DeckFormats.register(java.nio.file.Path.of(config.getServerConfig()));
            System.out.println("[proxy] " + formats + " deck formats from " + config.getServerConfig());
        }

        StockSessions sessions = new StockSessions(config);
        RpcServer server = new RpcServer(config, new StockApi(config, sessions).registry());
        server.start();
        System.out.println("[proxy] XMage server " + config.getServerHost() + ":" + config.getServerPort()
                + ", web clients on ws://" + config.getBindAddress() + ":" + config.getWsPort() + "/");

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            sessions.shutdown();
            try {
                server.stop(1000);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }));
    }
}
