import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

import soc.server.SOCServer;
import soc.server.genericServer.StringConnection;

/**
 * Exposes a local StringConnection server to a test process over stdio.
 * Commands are OPEN, SEND, CLOSE and QUIT. Protocol frames are base64 encoded.
 */
public class StringPortBridge
{
    private static final PrintStream output = System.out;
    private static final Map<String, StringConnection> clients = new HashMap<String, StringConnection>();

    private static synchronized void emit(String line)
    {
        output.println(line);
        output.flush();
    }

    public static void main(String[] args) throws Exception
    {
        System.setOut(System.err);
        Properties props = new Properties();
        props.setProperty("jsettlers.startrobots", "7");
        String port = "web-string-test";
        SOCServer server = new SOCServer(port, props);
        server.start();
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        try
        {
            String line;
            while ((line = input.readLine()) != null)
            {
                String[] fields = line.split(" ", 3);
                if ("OPEN".equals(fields[0]))
                {
                    final String id = fields[1];
                    final StringConnection client = new StringConnection();
                    client.connect(port);
                    clients.put(id, client);
                    Thread reader = new Thread(new Runnable()
                    {
                        public void run()
                        {
                            try
                            {
                                while (true)
                                {
                                    String frame = client.readNext();
                                    emit("FRAME " + id + " " + Base64.getEncoder().encodeToString(
                                        frame.getBytes(StandardCharsets.UTF_8)));
                                }
                            } catch (Exception e) {
                                emit("CLOSED " + id);
                            }
                        }
                    });
                    reader.setDaemon(true);
                    reader.start();
                    emit("OPENED " + id);
                } else if ("SEND".equals(fields[0])) {
                    clients.get(fields[1]).put(new String(Base64.getDecoder().decode(fields[2]), StandardCharsets.UTF_8));
                } else if ("CLOSE".equals(fields[0])) {
                    StringConnection client = clients.remove(fields[1]);
                    if (client != null)
                        client.disconnect();
                } else if ("QUIT".equals(fields[0])) {
                    break;
                }
            }
        } finally {
            for (StringConnection client : clients.values())
                client.disconnect();
            server.stopServer(null);
        }
        System.exit(0);
    }
}
