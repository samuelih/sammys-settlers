/**
 * Sammys-Settlers - An online multiplayer version of the game Settlers of Catan
 * This file Copyright (C) 2026 Jeremy D Monin <jeremy@nand.net>
 *
 * This program is free software; you can redistribute it and/or
 * modify it under the terms of the GNU General Public License
 * as published by the Free Software Foundation; either version 3
 * of the License, or (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * The maintainer of this program can be reached at jsettlers@nand.net
 **/
package soc.message;

import java.util.StringTokenizer;

/**
 * Client request to upload and register a custom map JSON document with the running server.
 *<P>
 * The JSON is UTF-8 text encoded as Base64 so it cannot contain SOCMessage delimiters.
 * Server replies with {@link SOCScenarioInfo} for the registered custom scenario, or a
 * {@link SOCStatusMessage} error if validation or registration fails.
 *
 * @since 2.7.00
 */
public class SOCCustomMapUpload extends SOCMessage
    implements SOCMessageFromUnauthClient
{
    private static final long serialVersionUID = 2700L;

    /** Filename used to derive the custom scenario key. */
    private final String filename;

    /** Base64-encoded UTF-8 JSON document text. */
    private final String jsonBase64;

    /**
     * Create a custom-map upload request.
     *
     * @param filename  Filename used to derive the scenario key; should end with {@code .map.json}
     * @param jsonBase64  Base64-encoded UTF-8 JSON document text
     * @throws IllegalArgumentException if either parameter is blank or contains SOCMessage separators
     */
    public SOCCustomMapUpload(final String filename, final String jsonBase64)
        throws IllegalArgumentException
    {
        messageType = CUSTOMMAPUPLOAD;
        if (! isSingleLineAndSafe(filename) || (filename.indexOf(sep2_char) != -1))
            throw new IllegalArgumentException("filename");
        if (! isSingleLineAndSafe(jsonBase64) || (jsonBase64.indexOf(sep2_char) != -1))
            throw new IllegalArgumentException("jsonBase64");
        this.filename = filename;
        this.jsonBase64 = jsonBase64;
    }

    /**
     * Get the filename used to derive the scenario key.
     *
     * @return the upload filename
     */
    public String getFilename()
    {
        return filename;
    }

    /**
     * Get the Base64-encoded UTF-8 JSON document text.
     *
     * @return the encoded JSON payload
     */
    public String getJsonBase64()
    {
        return jsonBase64;
    }

    /**
     * CUSTOMMAPUPLOAD sep filename sep2 jsonBase64.
     *
     * @return the command string
     */
    @Override
    public String toCmd()
    {
        return Integer.toString(CUSTOMMAPUPLOAD) + sep + filename + sep2 + jsonBase64;
    }

    /**
     * Parse the data portion of a custom-map upload request.
     *
     * @param s  filename sep2 jsonBase64
     * @return the parsed message, or null if garbled
     */
    public static SOCCustomMapUpload parseDataStr(final String s)
    {
        if (s == null)
            return null;

        final String filename, jsonBase64;
        final StringTokenizer st = new StringTokenizer(s, sep2);
        try
        {
            filename = st.nextToken();
            jsonBase64 = st.nextToken();
        }
        catch (Exception e)
        {
            return null;
        }

        try
        {
            return new SOCCustomMapUpload(filename, jsonBase64);
        }
        catch (IllegalArgumentException e)
        {
            return null;
        }
    }

    /**
     * Human-readable debug form.
     *
     * @return a string with field names and payload length, not the full map JSON
     */
    @Override
    public String toString()
    {
        return "SOCCustomMapUpload:filename=" + filename + "|jsonBase64Length=" + jsonBase64.length();
    }
}
