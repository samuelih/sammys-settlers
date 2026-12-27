/* Sammys-Settlers. Distributed under the GNU General Public License, version 3 or later. */
package soc.server.genericServer;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * WebSocket-only appearance controls. Serialize joins, saves and broadcasts so a newly
 * greeted client cannot miss an update or receive an older state after a newer one.
 * @since 2.7.00
 */
final class WebSocketTheme
{
    /** Permitted asset names for either field.
     * @since 2.7.00
     */
    private static final List<String> STYLES = Arrays.asList("nouveau", "watercolor", "oil", "comic", "clay");

    /** Greeted clients and whether each has successfully saved a theme on this socket.
     * @since 2.7.00
     */
    private final Map<WebSocketConnection, Boolean> clients = new HashMap<>();

    /** An absent or malformed key disables changes.
     * @since 2.7.00
     */
    private final byte[] adminKey;

    /** Optional file containing just the two style names, separated by a pipe.
     * @since 2.7.00
     */
    private final Path file;

    /** Current tile and portrait names in wire order.
     * @since 2.7.00
     */
    private String state = "nouveau|nouveau";

    /** Initialize from server configuration, ignoring unreadable or unrecognized saved state.
     * @since 2.7.00
     */
    WebSocketTheme(final String key, final String filename)
    {
        adminKey = (key != null && key.codePointCount(0, key.length()) >= 16
            && key.codePoints().noneMatch(c -> c == '|' || Character.isWhitespace(c)
                || Character.isSpaceChar(c) || Character.isISOControl(c)))
            ? key.getBytes(StandardCharsets.UTF_8) : null;
        file = (filename == null || filename.isEmpty()) ? null : Paths.get(filename).toAbsolutePath();
        if (adminKey != null && file != null && Files.isRegularFile(file))
        {
            try
            {
                final List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
                if (lines.size() == 1)
                {
                    final String[] pair = lines.get(0).split("\\|", -1);
                    if (pair.length == 2 && STYLES.contains(pair[0]) && STYLES.contains(pair[1]))
                        state = lines.get(0);
                }
            }
            catch (IOException e)
            {
                System.err.println("Unable to read JSETTLERS_THEME_FILE, using default appearance.");
            }
        }
    }

    /** Publish the current state after the server greeting.
     * @since 2.7.00
     */
    synchronized void join(final WebSocketConnection client)
    {
        if (adminKey != null && client.isConnected())
        {
            clients.put(client, false);
            client.put("@theme|state|" + state);
        }
    }

    /** Remove a closing or failed connection.
     * @since 2.7.00
     */
    synchronized void leave(final WebSocketConnection client)
    {
        clients.remove(client);
    }

    /** Validate, persist and publish an admin change without echoing any untrusted data.
     * @since 2.7.00
     */
    synchronized void handle(final WebSocketConnection sender, final String message)
    {
        final Boolean authorized = clients.get(sender);
        if (authorized == null)
        {
            sender.put("@theme|error|denied");
            return;  // <--- Early return: Disabled or not an active session ---
        }

        final String[] fields = message.split("\\|", 6);
        if (fields.length != 5 || ! "@theme".equals(fields[0]) || ! "set".equals(fields[1]))
        {
            sender.put("@theme|error|invalid");
            return;  // <--- Early return: Malformed command ---
        }
        if (fields[4].isEmpty() ? ! authorized
            : ! MessageDigest.isEqual(adminKey, fields[4].getBytes(StandardCharsets.UTF_8)))
        {
            sender.put("@theme|error|denied");
            return;  // <--- Early return: Not authorized ---
        }
        if (! STYLES.contains(fields[2]) || ! STYLES.contains(fields[3]))
        {
            sender.put("@theme|error|invalid");
            return;  // <--- Early return: Unknown style ---
        }

        final String next = fields[2] + "|" + fields[3];
        if (file != null)
        {
            try
            {
                save(next);
            }
            catch (IOException | SecurityException e)
            {
                sender.put("@theme|error|storage");
                return;  // <--- Early return: Keep the previous live state ---
            }
        }
        state = next;
        clients.put(sender, true);
        for (WebSocketConnection client : clients.keySet())
            client.put("@theme|state|" + state);
        sender.put("@theme|saved");
    }

    /** Replace the file only after the complete new state is written.
     * @since 2.7.00
     */
    private void save(final String next) throws IOException
    {
        if (file.getParent() == null)
            throw new IOException("Missing parent directory");
        final Path tmp = Files.createTempFile(file.getParent(), ".theme-", ".tmp");
        try
        {
            Files.write(tmp, next.getBytes(StandardCharsets.UTF_8));
            Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        }
        finally
        {
            Files.deleteIfExists(tmp);
        }
    }
}
