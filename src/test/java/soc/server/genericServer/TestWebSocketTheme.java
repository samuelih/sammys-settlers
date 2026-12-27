/* Sammys-Settlers. Distributed under the GNU General Public License, version 3 or later. */
package soc.server.genericServer;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import static org.junit.Assert.assertEquals;

/**
 * Test theme control frames with recording connections.
 * @since 2.7.00
 */
public class TestWebSocketTheme
{
    /** Test credential with exactly sixteen characters.
     * @since 2.7.00
     */
    private static final String KEY = "test-only-key-16";
    /** Valid change request prefix.
     * @since 2.7.00
     */
    private static final String SET = "@theme|set|oil|comic|";
    /** Expected initial state.
     * @since 2.7.00
     */
    private static final String DEFAULT = "@theme|state|nouveau|nouveau";
    /** Expected persisted state.
     * @since 2.7.00
     */
    private static final String UPDATED = "@theme|state|oil|comic";

    /** Private test directory.
     * @since 2.7.00
     */
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    /** Capture each outbound frame without opening a socket.
     * @since 2.7.00
     */
    private static final class Client extends WebSocketConnection
    {
        /** Outbound frames in arrival order.
         * @since 2.7.00
         */
        final List<String> messages = new ArrayList<>();

        /** Register this recording client.
         * @since 2.7.00
         */
        Client(final WebSocketTheme themes)
        {
            super(null, null);
            themes.join(this);
        }

        @Override public boolean isConnected()
        {
            return true;
        }

        @Override public void put(final String msg)
        {
            messages.add(msg);
        }
    }

    /** Check ordered replies, broadcasts, late connections and restart.
     * @since 2.7.00
     */
    @Test public void broadcastAndRestart() throws IOException
    {
        final File file = new File(folder.getRoot(), "theme");
        final WebSocketTheme themes = new WebSocketTheme(KEY, file.getPath());
        final Client admin = new Client(themes);
        final Client viewer = new Client(themes);
        final Client gone = new Client(themes);
        themes.leave(gone);
        themes.handle(admin, SET + KEY);
        assertEquals(Arrays.asList(DEFAULT, UPDATED, "@theme|saved"), admin.messages);
        assertEquals(Arrays.asList(DEFAULT, UPDATED), viewer.messages);
        assertEquals(Arrays.asList(DEFAULT), gone.messages);
        assertEquals(Arrays.asList(UPDATED), new Client(themes).messages);
        assertEquals(Arrays.asList("oil|comic"), Files.readAllLines(file.toPath(), StandardCharsets.UTF_8));
        assertEquals(Arrays.asList(UPDATED), new Client(new WebSocketTheme(KEY, file.getPath())).messages);
    }

    /** Reject malformed frames, invalid styles and wrong credentials.
     * @since 2.7.00
     */
    @Test public void rejectInvalidRequests()
    {
        final WebSocketTheme themes = new WebSocketTheme(KEY, null);
        final Client sender = new Client(themes);
        final Client viewer = new Client(themes);
        themes.handle(sender, SET + "wrong");
        themes.handle(sender, SET + KEY + "|extra");
        themes.handle(sender, "@theme|set|Oil|comic|" + KEY);
        themes.handle(sender, "@theme|set|oil|../tile|" + KEY);
        assertEquals(Arrays.asList(DEFAULT, "@theme|error|denied", "@theme|error|invalid",
            "@theme|error|invalid", "@theme|error|invalid"), sender.messages);
        assertEquals(Arrays.asList(DEFAULT), viewer.messages);
    }

    /** Disable changes for missing or unusable server credentials.
     * @since 2.7.00
     */
    @Test public void disabledKeys()
    {
        for (String bad : new String[]{ null, "", "short", KEY + " ", KEY + "\n", KEY + "|", KEY + "\t" })
        {
            final WebSocketTheme themes = new WebSocketTheme(bad, null);
            final Client sender = new Client(themes);
            assertEquals(0, sender.messages.size());
            themes.handle(sender, SET + (bad != null && ! bad.contains("|") ? bad : KEY));
            assertEquals(Arrays.asList("@theme|error|denied"), sender.messages);
        }
    }

    /** Allow empty credentials only on the socket which successfully saved, until it leaves.
     * @since 2.7.00
     */
    @Test public void socketAuthorization()
    {
        final WebSocketTheme themes = new WebSocketTheme(KEY, null);
        final Client sender = new Client(themes);
        final Client other = new Client(themes);
        themes.handle(sender, SET + KEY);
        themes.handle(other, SET);
        themes.handle(sender, "@theme|set|clay|nouveau|");
        final String second = "@theme|state|clay|nouveau";
        assertEquals(Arrays.asList(DEFAULT, UPDATED, "@theme|error|denied", second), other.messages);
        assertEquals(Arrays.asList(DEFAULT, UPDATED, "@theme|saved", second, "@theme|saved"), sender.messages);
        themes.leave(sender);
        sender.messages.clear();
        themes.join(sender);
        themes.handle(sender, SET);
        assertEquals(Arrays.asList(second, "@theme|error|denied"), sender.messages);
    }

    /** Accept updates without a configured file.
     * @since 2.7.00
     */
    @Test public void inMemoryUpdate()
    {
        final WebSocketTheme themes = new WebSocketTheme(KEY, null);
        final Client sender = new Client(themes);
        themes.handle(sender, "@theme|set|clay|watercolor|" + KEY);
        assertEquals(Arrays.asList(DEFAULT, "@theme|state|clay|watercolor", "@theme|saved"), sender.messages);
    }

    /** Retain previous state if the destination is a directory.
     * @since 2.7.00
     */
    @Test public void storageFailure()
    {
        final WebSocketTheme themes = new WebSocketTheme(KEY, folder.getRoot().getPath());
        final Client sender = new Client(themes);
        themes.handle(sender, SET + KEY);
        themes.handle(sender, SET);
        assertEquals(Arrays.asList(DEFAULT, "@theme|error|storage", "@theme|error|denied"), sender.messages);
        assertEquals(Arrays.asList(DEFAULT), new Client(themes).messages);
    }
}
