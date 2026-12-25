import java.util.HashMap;
import java.util.Map;
import mage.interfaces.MageServer;
import mage.remote.Connection;
import mage.utils.MageVersion;
import mage.interfaces.ServerState;
import org.jboss.remoting.InvokerLocator;
import org.jboss.remoting.transporter.TransporterClient;

/** Asks an XMage server for its state (version, game types) without logging in. */
public class XMageProbe {
    public static void main(String[] args) throws Throwable {
        Connection connection = new Connection();
        connection.setHost(args[0]);
        connection.setPort(args.length > 1 ? Integer.parseInt(args[1]) : 17171);
        Map<String, String> metadata = new HashMap<>();
        metadata.put("generalizeSocketException", "true");
        String uri = new InvokerLocator(connection.getURI()).getLocatorURI();
        System.out.println("uri: " + uri);
        MageServer server = (MageServer) TransporterClient.createTransporterClient(uri, MageServer.class, metadata);
        try {
            ServerState state = server.getServerState();
            MageVersion version = state.getVersion();
            System.out.println("version: " + version);
        } finally {
            TransporterClient.destroyTransporterClient(server);
        }
    }
}
