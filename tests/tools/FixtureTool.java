import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * MotoFix E2E Fixture & Verification Helper.
 * Reads DB and Supabase Storage configuration strictly from Backend .env without hardcoding secrets.
 */
public class FixtureTool {
    private static final String DEFAULT_ENV_PATH = "..\\IE104-InternetVaCongNgheWeb-Backend\\.env";
    private static final String BASE_URL = System.getenv().getOrDefault("MOTOFIX_API_BASE", "http://localhost:8080");
    private static final String TEST_PASSWORD = System.getenv().getOrDefault("E2E_FIXTURE_PASSWORD", "E2ePhase1@Password!");

    private static final List<String[]> FIXTURES = List.of(
        new String[]{"E2E Customer Phase1", "e2e.customer.phase1@motofix.test", "0999000101", "CUSTOMER"},
        new String[]{"E2E Provider Phase1", "e2e.provider.phase1@motofix.test", "0999000102", "PROVIDER"},
        new String[]{"E2E Admin Phase1", "e2e.admin.phase1@motofix.test", "0999000103", "ADMIN"},
        new String[]{"E2E Dual Role Phase2", "e2e.dual.phase2@motofix.test", "0999000104", "DUAL"}
    );

    public static void main(String[] args) throws Exception {
        if (args.length == 0) {
            System.err.println(
                "Usage: setup | cleanup | list-fixture-media | delete-storage-object[s] <bucket> <path...> | " +
                "revoke <email> | get-reset-token <email> | expire-reset-token <email> | lock-user <email> | " +
                "create-active-booking <email> | delete-fixture-bookings <email> | create-other-vehicle <email> | " +
                "setup-provider-candidate <email> <lat> <lng> <radiusKm> | approve-provider <email> | " +
                "reject-provider <email> <reason> | set-provider-location-age <email> <secondsAgo> | " +
                "expire-offer <offerId> | select-offer <customerEmail> <bookingId> [offerId] | " +
                "backdate-booking-search <bookingId> <minutesAgo> | provider-accept-offer <providerEmail> <bookingId>"
            );
            System.exit(1);
        }

        Map<String, String> env = loadEnv();
        if ("delete-storage-object".equals(args[0]) || "delete-storage-objects".equals(args[0])) {
            if (args.length < 3) {
                System.err.println("Usage: delete-storage-object[s] <bucket> <objectPath> [<objectPath>...]");
                System.exit(1);
            }
            String bucket = args[1];
            String[] paths = new String[args.length - 2];
            System.arraycopy(args, 2, paths, 0, paths.length);
            deleteStorageObjects(env, bucket, paths);
            return;
        }

        String url = env.get("DB_URL");
        String user = env.get("DB_USERNAME");
        String pass = env.get("DB_PASSWORD");

        DriverManager.setLoginTimeout(15);
        Connection conn = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                conn = DriverManager.getConnection(url, user, pass);
                break;
            } catch (Exception e) {
                if (attempt == 2) throw e;
                Thread.sleep(1000);
            }
        }
        try (Connection c = conn) {
            switch (args[0]) {
                case "setup" -> setup(c);
                case "cleanup" -> cleanup(c);
                case "list-fixture-media" -> listFixtureMedia(c);
                case "revoke" -> revoke(c, args[1]);
                case "get-reset-token" -> getResetToken(c, args[1]);
                case "expire-reset-token" -> expireResetToken(c, args[1]);
                case "lock-user" -> lockUser(c, args[1]);
                case "create-active-booking" -> createActiveBooking(c, args[1]);
                case "delete-fixture-bookings" -> deleteFixtureBookings(c, args[1]);
                case "create-other-vehicle" -> createOtherVehicle(c, args[1]);
                case "setup-provider-candidate" -> setupProviderCandidate(c, args[1], Double.parseDouble(args[2]), Double.parseDouble(args[3]), Double.parseDouble(args[4]));
                case "approve-provider" -> approveOrRejectProvider(c, args[1], true, null);
                case "reject-provider" -> approveOrRejectProvider(c, args[1], false, args.length > 2 ? args[2] : "Ho so chua dat yeu cau");
                case "set-provider-location-age" -> setProviderLocationAge(c, args[1], Integer.parseInt(args[2]));
                case "expire-offer" -> expireOffer(c, args[1]);
                case "select-offer" -> selectOffer(c, args[1], args[2], args.length > 3 ? args[3] : null);
                case "backdate-booking-search" -> backdateBookingSearch(c, args[1], Integer.parseInt(args[2]));
                case "provider-accept-offer" -> providerAcceptOffer(args[1], args[2]);
                case "seed-chat-messages" -> seedChatMessages(c, args[1], args[2], Integer.parseInt(args[3]));
                case "set-booking-status" -> setBookingStatus(c, args[1], args[2]);
                case "count-fixture-chat" -> countFixtureChat(c);
                case "seed-completed-booking" -> seedCompletedBooking(
                    c, args[1], args[2],
                    Integer.parseInt(args[3]), Integer.parseInt(args[4]),
                    args[5], Long.parseLong(args[6]),
                    args.length > 7 && Boolean.parseBoolean(args[7])
                );
                case "seed-cancelled-booking" -> seedCancelledBooking(c, args[1], args[2]);
                case "seed-waiting-payment-booking" -> seedWaitingPaymentBooking(c, args[1], args[2], Long.parseLong(args[3]));
                case "set-booking-completed-seconds-ago" -> setBookingCompletedSecondsAgo(c, args[1], Long.parseLong(args[2]));
                case "count-fixture-reviews" -> countFixtureReviews(c);
                case "create-second-admin" -> createSecondAdmin(c);
                case "seed-pending-providers" -> seedPendingProviders(c, Integer.parseInt(args[1]));
                case "get-provider-id" -> printProviderId(c, args[1]);
                case "find-pending-page" -> findPendingPage(c, args[1], Integer.parseInt(args[2]));
                default -> throw new IllegalArgumentException("Unknown cmd: " + args[0]);
            }
        }
    }

    private static Path resolveEnvPath() {
        String configured = System.getenv("MOTOFIX_BACKEND_ENV");
        if (configured != null && !configured.isBlank()) {
            return Path.of(configured);
        }
        Path candidate1 = Path.of(DEFAULT_ENV_PATH);
        if (Files.exists(candidate1)) return candidate1;
        Path candidate2 = Path.of("d:\\IE104-DoAn\\IE104-InternetVaCongNgheWeb-Backend\\.env");
        if (Files.exists(candidate2)) return candidate2;
        throw new IllegalStateException("Cannot locate Backend .env file. Set MOTOFIX_BACKEND_ENV.");
    }

    private static Map<String, String> loadEnv() throws Exception {
        Map<String, String> map = new HashMap<>();
        for (String line : Files.readAllLines(resolveEnvPath())) {
            String t = line.trim();
            if (t.isEmpty() || t.startsWith("#")) continue;
            int idx = t.indexOf('=');
            if (idx > 0) {
                map.put(t.substring(0, idx).trim(), t.substring(idx + 1).trim());
            }
        }
        return map;
    }

    private static String loginAccessToken(HttpClient http, String email) throws Exception {
        String body = String.format("{\"email\":\"%s\",\"password\":\"%s\"}", email, TEST_PASSWORD);
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/auth/login"))
            .header("Content-Type", "application/json")
            .header("Origin", "http://localhost:5173")
            .header("X-MotoFix-CSRF", "1")
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            throw new IllegalStateException("Login failed for " + email + ": " + res.statusCode() + " " + res.body());
        }
        Matcher m = Pattern.compile("\"accessToken\"\\s*:\\s*\"([^\"]+)\"").matcher(res.body());
        if (!m.find()) {
            throw new IllegalStateException("Missing accessToken in login response: " + res.body());
        }
        return m.group(1);
    }

    private static void setup(Connection conn) throws Exception {
        cleanup(conn);
        HttpClient http = HttpClient.newHttpClient();
        for (String[] f : FIXTURES) {
            String json = String.format(
                "{\"fullName\":\"%s\",\"email\":\"%s\",\"phone\":\"%s\",\"password\":\"%s\"}",
                f[0], f[1], f[2], TEST_PASSWORD
            );
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(BASE_URL + "/api/auth/register"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 201) {
                throw new IllegalStateException("Register failed for " + f[1] + ": " + res.statusCode() + " " + res.body());
            }

            if ("DUAL".equals(f[3])) {
                assignRoles(conn, f[1], List.of("CUSTOMER", "PROVIDER"), "CUSTOMER");
            } else if (!"CUSTOMER".equals(f[3])) {
                assignRoles(conn, f[1], List.of(f[3]), f[3]);
            }
            System.out.println("Created fixture: " + f[1] + " (" + f[3] + ")");
        }
    }

    private static void setupProviderCandidate(
        Connection conn,
        String email,
        double lat,
        double lng,
        double radiusKm
    ) throws Exception {
        String normalizedEmail = email.trim().toLowerCase();
        assignRoles(conn, normalizedEmail, List.of("PROVIDER"), "PROVIDER");

        Object userId;
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM users WHERE email = ?")) {
            ps.setString(1, normalizedEmail);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new IllegalStateException("Provider fixture user not found: " + normalizedEmail);
                }
                userId = rs.getObject(1);
            }
        }

        boolean exists;
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM provider_profile WHERE user_id = ?")) {
            ps.setObject(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                exists = rs.next();
            }
        }

        if (exists) {
            try (PreparedStatement upd = conn.prepareStatement(
                "UPDATE provider_profile SET approval_status = 'APPROVED', is_active = TRUE, business_name = 'Gara E2E MotoFix', " +
                "base_lat = ?, base_lng = ?, service_radius_km = ?, rating_avg = 4.9, rating_count = 18, updated_at = now() WHERE user_id = ?"
            )) {
                upd.setDouble(1, lat);
                upd.setDouble(2, lng);
                upd.setDouble(3, radiusKm);
                upd.setObject(4, userId);
                upd.executeUpdate();
            }
        } else {
            try (PreparedStatement ins = conn.prepareStatement(
                "INSERT INTO provider_profile(id, user_id, business_name, address, base_lat, base_lng, service_radius_km, approval_status, is_active, rating_avg, rating_count, created_at, updated_at) " +
                "VALUES (gen_random_uuid(), ?, 'Gara E2E MotoFix', 'TP. H\u1ed3 Ch\u00ed Minh', ?, ?, ?, 'APPROVED', TRUE, 4.9, 18, now(), now())"
            )) {
                ins.setObject(1, userId);
                ins.setDouble(2, lat);
                ins.setDouble(3, lng);
                ins.setDouble(4, radiusKm);
                ins.executeUpdate();
            }
        }

        HttpClient http = HttpClient.newHttpClient();
        String token = loginAccessToken(http, normalizedEmail);
        String locJson = String.format(
            "{\"latitude\":%s,\"longitude\":%s,\"accuracyM\":10.0,\"recordedAt\":\"%s\"}",
            lat, lng, Instant.now().toString()
        );
        HttpRequest locReq = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/providers/me/location"))
            .header("Content-Type", "application/json")
            .header("Origin", "http://localhost:5173")
            .header("X-MotoFix-CSRF", "1")
            .header("Authorization", "Bearer " + token)
            .PUT(HttpRequest.BodyPublishers.ofString(locJson))
            .build();
        HttpResponse<String> locRes = http.send(locReq, HttpResponse.BodyHandlers.ofString());
        if (locRes.statusCode() != 200) {
            throw new IllegalStateException("Update provider location failed: " + locRes.statusCode() + " " + locRes.body());
        }
        System.out.println("Configured active provider candidate: " + normalizedEmail);
    }

    private static void approveOrRejectProvider(
        Connection conn,
        String targetEmail,
        boolean approve,
        String reason
    ) throws Exception {
        String providerId;
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT pp.id::text FROM provider_profile pp JOIN users u ON u.id = pp.user_id WHERE u.email = ?"
        )) {
            ps.setString(1, targetEmail.trim().toLowerCase());
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new IllegalStateException("Provider profile not found for: " + targetEmail);
                }
                providerId = rs.getString(1);
            }
        }

        HttpClient http = HttpClient.newHttpClient();
        String adminToken = loginAccessToken(http, "e2e.admin.phase1@motofix.test");

        String endpoint = approve
            ? BASE_URL + "/api/admin/providers/" + providerId + "/approve"
            : BASE_URL + "/api/admin/providers/" + providerId + "/reject";
        String body = approve ? "{}" : String.format("{\"reason\":\"%s\"}", reason.replace("\"", "\\\""));

        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(endpoint))
            .header("Content-Type", "application/json")
            .header("Origin", "http://localhost:5173")
            .header("X-MotoFix-CSRF", "1")
            .header("Authorization", "Bearer " + adminToken)
            .method("PATCH", HttpRequest.BodyPublishers.ofString(body))
            .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            throw new IllegalStateException("Admin provider action failed: " + res.statusCode() + " " + res.body());
        }
        System.out.println((approve ? "Approved" : "Rejected") + " provider " + targetEmail + " (" + providerId + ")");
    }

    private static void setProviderLocationAge(Connection conn, String email, int secondsAgo) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE provider_locations SET recorded_at = now() - (? * interval '1 second'), updated_at = now() - (? * interval '1 second') " +
            "WHERE provider_id = (SELECT pp.id FROM provider_profile pp JOIN users u ON u.id = pp.user_id WHERE u.email = ?)"
        )) {
            ps.setInt(1, secondsAgo);
            ps.setInt(2, secondsAgo);
            ps.setString(3, email.trim().toLowerCase());
            int rows = ps.executeUpdate();
            if (rows == 0) {
                throw new IllegalStateException("No provider_locations row for: " + email);
            }
        }
    }

    private static void expireOffer(Connection conn, String offerId) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE booking_offers SET expires_at = now() - interval '1 minute', status = 'EXPIRED' WHERE id = ?::uuid"
        )) {
            ps.setString(1, offerId);
            ps.executeUpdate();
        }
    }

    private static void selectOffer(Connection conn, String customerEmail, String bookingId, String offerId) throws Exception {
        String resolvedOfferId = offerId;
        if (resolvedOfferId == null || resolvedOfferId.isBlank()) {
            try (PreparedStatement ps = conn.prepareStatement(
                "SELECT id::text FROM booking_offers WHERE booking_id = ?::uuid AND status = 'ACCEPTED' ORDER BY created_at DESC LIMIT 1"
            )) {
                ps.setString(1, bookingId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        throw new IllegalStateException("No ACCEPTED offer found for booking: " + bookingId);
                    }
                    resolvedOfferId = rs.getString(1);
                }
            }
        }

        HttpClient http = HttpClient.newHttpClient();
        String customerToken = loginAccessToken(http, customerEmail.trim().toLowerCase());
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/bookings/" + bookingId + "/offers/" + resolvedOfferId + "/select"))
            .header("Content-Type", "application/json")
            .header("Origin", "http://localhost:5173")
            .header("X-MotoFix-CSRF", "1")
            .header("Authorization", "Bearer " + customerToken)
            .POST(HttpRequest.BodyPublishers.ofString("{}"))
            .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            throw new IllegalStateException("Select offer failed: " + res.statusCode() + " " + res.body());
        }
        System.out.println("Customer selected offer: " + resolvedOfferId);
    }

    private static void backdateBookingSearch(Connection conn, String bookingId, int minutesAgo) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE bookings SET last_search_at = now() - (? * interval '1 minute') WHERE id = ?::uuid"
        )) {
            ps.setInt(1, minutesAgo);
            ps.setString(2, bookingId);
            int rows = ps.executeUpdate();
            if (rows == 0) {
                throw new IllegalStateException("Booking not found for backdate: " + bookingId);
            }
        }
    }

    private static void providerAcceptOffer(String providerEmail, String bookingId) throws Exception {
        HttpClient http = HttpClient.newHttpClient();
        String token = loginAccessToken(http, providerEmail.trim().toLowerCase());

        HttpRequest listReq = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/providers/incoming-offers"))
            .header("Authorization", "Bearer " + token)
            .GET()
            .build();
        HttpResponse<String> listRes = http.send(listReq, HttpResponse.BodyHandlers.ofString());
        if (listRes.statusCode() != 200) {
            throw new IllegalStateException("Failed to read incoming offers: " + listRes.statusCode() + " " + listRes.body());
        }

        Matcher m = Pattern.compile("\"offerId\"\\s*:\\s*\"([^\"]+)\"[^}]*\"bookingId\"\\s*:\\s*\"([^\"]+)\"|\"bookingId\"\\s*:\\s*\"([^\"]+)\"[^}]*\"offerId\"\\s*:\\s*\"([^\"]+)\"").matcher(listRes.body());
        String targetOfferId = null;
        while (m.find()) {
            String offerId = m.group(1) != null ? m.group(1) : m.group(4);
            String foundBookingId = m.group(2) != null ? m.group(2) : m.group(3);
            if (bookingId.equalsIgnoreCase(foundBookingId)) {
                targetOfferId = offerId;
                break;
            }
        }
        if (targetOfferId == null) {
            throw new IllegalStateException("No incoming offer found for booking " + bookingId + ". Response: " + listRes.body());
        }

        String acceptBody = "{\"estimatedMin\":150000,\"estimatedMax\":300000,\"estimatedArrivalMinutes\":12,\"note\":\"Co mat sau 12 phut de kiem tra xe.\"}";
        HttpRequest acceptReq = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/bookings/" + targetOfferId + "/offer/accept"))
            .header("Content-Type", "application/json")
            .header("Origin", "http://localhost:5173")
            .header("X-MotoFix-CSRF", "1")
            .header("Authorization", "Bearer " + token)
            .POST(HttpRequest.BodyPublishers.ofString(acceptBody))
            .build();
        HttpResponse<String> acceptRes = http.send(acceptReq, HttpResponse.BodyHandlers.ofString());
        if (acceptRes.statusCode() != 200) {
            throw new IllegalStateException("Accept offer failed: " + acceptRes.statusCode() + " " + acceptRes.body());
        }
        System.out.println("Provider accepted offer: " + targetOfferId);
    }

    private static Object ensureRole(Connection conn, String roleName) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM roles WHERE upper(name) = ?")) {
            ps.setString(1, roleName);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) return rs.getObject(1);
            }
        }
        try (PreparedStatement ps = conn.prepareStatement("INSERT INTO roles(id, name) VALUES (gen_random_uuid(), ?) RETURNING id")) {
            ps.setString(1, roleName);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                return rs.getObject(1);
            }
        }
    }

    private static void assignRoles(Connection conn, String email, List<String> roleNames, String currentRole) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM users WHERE email = ?")) {
            ps.setString(1, email);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                Object userId = rs.getObject(1);

                try (PreparedStatement del = conn.prepareStatement("DELETE FROM user_roles WHERE user_id = ?")) {
                    del.setObject(1, userId);
                    del.executeUpdate();
                }
                for (String roleName : roleNames) {
                    Object roleId = ensureRole(conn, roleName);
                    try (PreparedStatement ins = conn.prepareStatement("INSERT INTO user_roles(user_id, role_id) VALUES (?, ?)")) {
                        ins.setObject(1, userId);
                        ins.setObject(2, roleId);
                        ins.executeUpdate();
                    }
                }
                try (PreparedStatement upd = conn.prepareStatement("UPDATE users SET \"current_role\" = ? WHERE id = ?")) {
                    upd.setString(1, currentRole);
                    upd.setObject(2, userId);
                    upd.executeUpdate();
                }
            }
        }
    }

    private static void revoke(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE auth_sessions SET revoked_at = now() WHERE user_id = (SELECT id FROM users WHERE email = ?) AND revoked_at IS NULL"
        )) {
            ps.setString(1, email);
            int updated = ps.executeUpdate();
            System.out.println("Revoked sessions for " + email + ": " + updated);
        }
    }

    private static void getResetToken(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT password_reset_token FROM users WHERE email = ?"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    System.out.print(rs.getString(1));
                }
            }
        }
    }

    private static void expireResetToken(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE users SET password_reset_token_expiry = now() - interval '1 hour' WHERE email = ?"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            ps.executeUpdate();
        }
    }

    private static void lockUser(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE users SET status = 'locked' WHERE email = ?"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            ps.executeUpdate();
        }
    }

    private static void createActiveBooking(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO bookings(id, customer_id, problem_description, latitude, longitude, status, search_round, created_at, updated_at) " +
            "SELECT gen_random_uuid(), id, 'E2E active booking guard test', 10.7769, 106.7009, 'SEARCHING', 1, now(), now() FROM users WHERE email = ?"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            ps.executeUpdate();
        }
    }

    private static void deleteFixtureBookings(Connection conn, String email) throws Exception {
        String normalized = email.trim().toLowerCase();
        try (PreparedStatement psReviews = conn.prepareStatement(
            "DELETE FROM reviews WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE u.email = ?)"
        )) {
            psReviews.setString(1, normalized);
            psReviews.executeUpdate();
        }
        try (PreparedStatement psChat = conn.prepareStatement(
            "DELETE FROM chat_messages WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE u.email = ?) " +
            "OR sender_id IN (SELECT id FROM users WHERE email = ?)"
        )) {
            psChat.setString(1, normalized);
            psChat.setString(2, normalized);
            psChat.executeUpdate();
        }
        try (PreparedStatement psQuoteItems = conn.prepareStatement(
            "DELETE FROM repair_quote_items WHERE quote_id IN (" +
            "SELECT rq.id FROM repair_quotes rq JOIN bookings b ON b.id = rq.booking_id JOIN users u ON u.id = b.customer_id WHERE u.email = ?)"
        )) {
            psQuoteItems.setString(1, email.trim().toLowerCase());
            psQuoteItems.executeUpdate();
        }
        try (PreparedStatement psQuotes = conn.prepareStatement(
            "DELETE FROM repair_quotes WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE u.email = ?)"
        )) {
            psQuotes.setString(1, email.trim().toLowerCase());
            psQuotes.executeUpdate();
        }
        try (PreparedStatement psOffers = conn.prepareStatement(
            "DELETE FROM booking_offers WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE u.email = ?)"
        )) {
            psOffers.setString(1, email.trim().toLowerCase());
            psOffers.executeUpdate();
        }
        try (PreparedStatement psMedia = conn.prepareStatement(
            "DELETE FROM booking_media WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE u.email = ?)"
        )) {
            psMedia.setString(1, email.trim().toLowerCase());
            psMedia.executeUpdate();
        }
        try (PreparedStatement ps = conn.prepareStatement(
            "DELETE FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email = ?)"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            ps.executeUpdate();
        }
    }

    private static void createOtherVehicle(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO customer_vehicles(id, customer_id, brand, model, license_plate, created_at, updated_at) " +
            "SELECT gen_random_uuid(), id, 'Yamaha', 'Sirius', '59Z9-99999', now(), now() FROM users WHERE email = ? RETURNING id"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    System.out.print(rs.getObject(1));
                }
            }
        }
    }

    private static void listFixtureMedia(Connection conn) throws Exception {
        try (PreparedStatement ps1 = conn.prepareStatement(
            "SELECT avatar_url FROM users WHERE email LIKE 'e2e.%@motofix.test' AND avatar_url IS NOT NULL"
        ); ResultSet rs1 = ps1.executeQuery()) {
            while (rs1.next()) System.out.println(rs1.getString(1));
        }
        try (PreparedStatement ps2 = conn.prepareStatement(
            "SELECT id_document_url, business_license_url FROM provider_profile pp JOIN users u ON u.id = pp.user_id WHERE u.email LIKE 'e2e.%@motofix.test'"
        ); ResultSet rs2 = ps2.executeQuery()) {
            while (rs2.next()) {
                if (rs2.getString(1) != null) System.out.println(rs2.getString(1));
                if (rs2.getString(2) != null) System.out.println(rs2.getString(2));
            }
        }
        try (PreparedStatement ps3 = conn.prepareStatement(
            "SELECT bm.url FROM booking_media bm JOIN bookings b ON b.id = bm.booking_id JOIN users u ON u.id = b.customer_id WHERE u.email LIKE 'e2e.%@motofix.test' AND bm.url IS NOT NULL"
        ); ResultSet rs3 = ps3.executeQuery()) {
            while (rs3.next()) System.out.println(rs3.getString(1));
        }
    }

    private static void cleanup(Connection conn) throws Exception {
        try (PreparedStatement delReviews = conn.prepareStatement(
            "DELETE FROM reviews WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')) " +
            "OR provider_id IN (SELECT id FROM provider_profile WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delReviews.executeUpdate();
        }
        try (PreparedStatement delChat = conn.prepareStatement(
            "DELETE FROM chat_messages WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')) " +
            "OR sender_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delChat.executeUpdate();
        }
        try (PreparedStatement delQuoteItems = conn.prepareStatement(
            "DELETE FROM repair_quote_items WHERE quote_id IN (" +
            "SELECT rq.id FROM repair_quotes rq JOIN bookings b ON b.id = rq.booking_id WHERE b.customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delQuoteItems.executeUpdate();
        }
        try (PreparedStatement delQuotes = conn.prepareStatement(
            "DELETE FROM repair_quotes WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delQuotes.executeUpdate();
        }
        try (PreparedStatement delOffers = conn.prepareStatement(
            "DELETE FROM booking_offers WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')) " +
            "OR provider_id IN (SELECT id FROM provider_profile WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delOffers.executeUpdate();
        }
        try (PreparedStatement delMedia = conn.prepareStatement(
            "DELETE FROM booking_media WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delMedia.executeUpdate();
        }
        try (PreparedStatement delBookings = conn.prepareStatement(
            "DELETE FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delBookings.executeUpdate();
        }
        try (PreparedStatement delLocations = conn.prepareStatement(
            "DELETE FROM provider_locations WHERE provider_id IN (SELECT id FROM provider_profile WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        )) {
            delLocations.executeUpdate();
        }
        try (PreparedStatement delProviderProfile = conn.prepareStatement(
            "DELETE FROM provider_profile WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delProviderProfile.executeUpdate();
        }
        try (PreparedStatement delVehicles = conn.prepareStatement(
            "DELETE FROM customer_vehicles WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delVehicles.executeUpdate();
        }
        try (PreparedStatement delRoles = conn.prepareStatement(
            "DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delRoles.executeUpdate();
        }
        try (PreparedStatement delSessions = conn.prepareStatement(
            "DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            delSessions.executeUpdate();
        }
        try (PreparedStatement ps = conn.prepareStatement(
            "DELETE FROM users WHERE email LIKE 'e2e.%@motofix.test' RETURNING email"
        )) {
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    System.out.println("Cleaned up fixture: " + rs.getString(1));
                }
            }
        }
    }

    private static void deleteStorageObjects(Map<String, String> env, String bucket, String... objectPaths) throws Exception {
        String supabaseUrl = env.get("SUPABASE_URL");
        String supabaseKey = env.get("SUPABASE_KEY");
        if (supabaseUrl == null || supabaseUrl.isBlank() || supabaseKey == null || supabaseKey.isBlank()) {
            throw new IllegalStateException("Missing SUPABASE_URL or SUPABASE_KEY in Backend .env");
        }
        String base = supabaseUrl.endsWith("/") ? supabaseUrl.substring(0, supabaseUrl.length() - 1) : supabaseUrl;
        HttpClient http = HttpClient.newHttpClient();
        for (String objectPath : objectPaths) {
            if (objectPath == null || objectPath.isBlank()) continue;
            String cleanPath = objectPath.startsWith("/") ? objectPath.substring(1) : objectPath;
            if (cleanPath.startsWith(bucket + "/")) {
                cleanPath = cleanPath.substring(bucket.length() + 1);
            }
            String target = base + "/storage/v1/object/" + bucket + "/" + cleanPath;
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(target))
                .header("apikey", supabaseKey)
                .header("Authorization", "Bearer " + supabaseKey)
                .DELETE()
                .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            System.out.println(bucket + "/" + cleanPath + " -> HTTP " + res.statusCode());
        }
    }

    private static void seedChatMessages(Connection conn, String bookingId, String senderEmail, int count) throws Exception {
        if (!senderEmail.trim().toLowerCase().startsWith("e2e.")) {
            throw new IllegalArgumentException("Refusing to seed non-fixture user: " + senderEmail);
        }
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO chat_messages(id, booking_id, sender_id, message, created_at) " +
            "SELECT gen_random_uuid(), b.id, s.id, 'Seed message #' || g.n, now() - (((? - g.n) + 30) * interval '1 second') " +
            "FROM bookings b " +
            "JOIN users c ON c.id = b.customer_id " +
            "JOIN users s ON lower(s.email) = ? " +
            "CROSS JOIN generate_series(1, ?) AS g(n) " +
            "WHERE b.id = ?::uuid AND c.email LIKE 'e2e.%@motofix.test'"
        )) {
            String email = senderEmail.trim().toLowerCase();
            ps.setInt(1, count);
            ps.setString(2, email);
            ps.setInt(3, count);
            ps.setString(4, bookingId);
            ps.executeUpdate();
            System.out.println("Seeded " + count + " chat messages for fixture booking " + bookingId);
        }
    }

    private static void setBookingStatus(Connection conn, String bookingId, String status) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE bookings SET status = ?, completed_at = CASE WHEN ? = 'COMPLETED' THEN now() ELSE completed_at END, updated_at = now() " +
            "WHERE id = ?::uuid AND customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            ps.setString(1, status);
            ps.setString(2, status);
            ps.setString(3, bookingId);
            int updated = ps.executeUpdate();
            System.out.println("Updated fixture booking " + bookingId + " to " + status + " (rows=" + updated + ")");
        }
    }

    private static void countFixtureChat(Connection conn) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT count(*) FROM chat_messages WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')) " +
            "OR sender_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        ); ResultSet rs = ps.executeQuery()) {
            if (rs.next()) {
                System.out.println(rs.getLong(1));
            }
        }
    }

    private static void seedCompletedBooking(
        Connection conn,
        String customerEmail,
        String providerEmail,
        int daysAgoCreated,
        int daysAgoCompleted,
        String paymentMethod,
        long amount,
        boolean withReview
    ) throws Exception {
        String cust = customerEmail.trim().toLowerCase();
        String prov = providerEmail.trim().toLowerCase();
        if (!cust.startsWith("e2e.") || !prov.startsWith("e2e.")) {
            throw new IllegalArgumentException("Refusing to seed non-fixture users");
        }
        String bookingId;
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO bookings(id, customer_id, provider_id, status, problem_description, address, latitude, longitude, vehicle_brand, vehicle_model, vehicle_license_plate, payment_method, search_round, created_at, updated_at, completed_at) " +
            "SELECT gen_random_uuid(), c.id, pp.id, 'COMPLETED', 'Thay bugi va bao duong noi E2E Phase08', '227 Nguyen Van Cu, Q.5, TP.HCM', 10.7629, 106.6821, 'Honda', 'Vision', '59X3-88888', ?, 1, " +
            "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day'), (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day'), (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day') " +
            "FROM users c, users p JOIN provider_profile pp ON pp.user_id = p.id WHERE lower(c.email) = ? AND lower(p.email) = ? RETURNING id::text"
        )) {
            ps.setString(1, paymentMethod);
            ps.setInt(2, daysAgoCreated);
            ps.setInt(3, daysAgoCompleted);
            ps.setInt(4, daysAgoCompleted);
            ps.setString(5, cust);
            ps.setString(6, prov);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalStateException("Failed to seed completed booking");
                bookingId = rs.getString(1);
            }
        }
        String quoteId;
        try (PreparedStatement psQ = conn.prepareStatement(
            "INSERT INTO repair_quotes(id, booking_id, version, diagnosis_note, total_amount, status, created_at, responded_at) " +
            "VALUES (gen_random_uuid(), ?::uuid, 1, 'Sua chua hoan tat E2E', ?, 'ACCEPTED', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day'), (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day')) RETURNING id::text"
        )) {
            psQ.setString(1, bookingId);
            psQ.setLong(2, amount);
            psQ.setInt(3, daysAgoCreated);
            psQ.setInt(4, daysAgoCreated);
            try (ResultSet rs = psQ.executeQuery()) {
                rs.next();
                quoteId = rs.getString(1);
            }
        }
        try (PreparedStatement psItem = conn.prepareStatement(
            "INSERT INTO repair_quote_items(id, quote_id, item_type, name, quantity, unit_price, amount, created_at) " +
            "VALUES (gen_random_uuid(), ?::uuid, 'PART', 'Phu tung bao duong E2E', 1, ?, ?, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day'))"
        )) {
            psItem.setString(1, quoteId);
            psItem.setLong(2, amount);
            psItem.setLong(3, amount);
            psItem.setInt(4, daysAgoCreated);
            psItem.executeUpdate();
        }
        if (withReview) {
            try (PreparedStatement psRev = conn.prepareStatement(
                "INSERT INTO reviews(id, booking_id, provider_id, rating, comment, created_at) " +
                "SELECT gen_random_uuid(), ?::uuid, provider_id, 5, 'Danh gia mau E2E Phase08', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 day') FROM bookings WHERE id = ?::uuid"
            )) {
                psRev.setString(1, bookingId);
                psRev.setInt(2, daysAgoCompleted);
                psRev.setString(3, bookingId);
                psRev.executeUpdate();
            }
            try (PreparedStatement psUpd = conn.prepareStatement(
                "UPDATE provider_profile pp SET rating_count = (SELECT count(*) FROM reviews r WHERE r.provider_id = pp.id), " +
                "rating_avg = COALESCE((SELECT round(avg(r.rating)::numeric, 1)::real FROM reviews r WHERE r.provider_id = pp.id), 0) " +
                "WHERE pp.user_id = (SELECT id FROM users WHERE lower(email) = ?)"
            )) {
                psUpd.setString(1, prov);
                psUpd.executeUpdate();
            }
        }
        System.out.print(bookingId);
    }

    private static void seedCancelledBooking(Connection conn, String customerEmail, String providerEmail) throws Exception {
        String cust = customerEmail.trim().toLowerCase();
        String prov = providerEmail.trim().toLowerCase();
        if (!cust.startsWith("e2e.") || !prov.startsWith("e2e.")) {
            throw new IllegalArgumentException("Refusing to seed non-fixture users");
        }
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO bookings(id, customer_id, provider_id, status, problem_description, address, latitude, longitude, vehicle_brand, vehicle_model, vehicle_license_plate, search_round, created_at, updated_at) " +
            "SELECT gen_random_uuid(), c.id, pp.id, 'CANCELLED', 'Don da huy E2E Phase08', '227 Nguyen Van Cu, Q.5, TP.HCM', 10.7629, 106.6821, 'Yamaha', 'Janus', '59B1-77777', 1, " +
            "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '1 hour', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '1 hour' " +
            "FROM users c, users p JOIN provider_profile pp ON pp.user_id = p.id WHERE lower(c.email) = ? AND lower(p.email) = ? RETURNING id::text"
        )) {
            ps.setString(1, cust);
            ps.setString(2, prov);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    System.out.print(rs.getString(1));
                }
            }
        }
    }

    private static void seedWaitingPaymentBooking(
        Connection conn,
        String customerEmail,
        String providerEmail,
        long amount
    ) throws Exception {
        String cust = customerEmail.trim().toLowerCase();
        String prov = providerEmail.trim().toLowerCase();
        if (!cust.startsWith("e2e.") || !prov.startsWith("e2e.")) {
            throw new IllegalArgumentException("Refusing to seed non-fixture users");
        }
        String bookingId;
        try (PreparedStatement ps = conn.prepareStatement(
            "INSERT INTO bookings(id, customer_id, provider_id, status, problem_description, address, latitude, longitude, vehicle_brand, vehicle_model, vehicle_license_plate, search_round, created_at, updated_at) " +
            "SELECT gen_random_uuid(), c.id, pp.id, 'WAITING_PAYMENT', 'Kiem thu thanh toan bien E2E Phase08', '227 Nguyen Van Cu, Q.5, TP.HCM', 10.7629, 106.6821, 'Honda', 'Winner X', '59C1-55555', 1, " +
            "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '20 minutes', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '2 minutes' " +
            "FROM users c, users p JOIN provider_profile pp ON pp.user_id = p.id WHERE lower(c.email) = ? AND lower(p.email) = ? RETURNING id::text"
        )) {
            ps.setString(1, cust);
            ps.setString(2, prov);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalStateException("Failed to seed waiting payment booking");
                bookingId = rs.getString(1);
            }
        }
        String quoteId;
        try (PreparedStatement psQ = conn.prepareStatement(
            "INSERT INTO repair_quotes(id, booking_id, version, diagnosis_note, total_amount, status, created_at, responded_at) " +
            "VALUES (gen_random_uuid(), ?::uuid, 1, 'Sua phanh truoc E2E', ?, 'ACCEPTED', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '15 minutes', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '14 minutes') RETURNING id::text"
        )) {
            psQ.setString(1, bookingId);
            psQ.setLong(2, amount);
            try (ResultSet rs = psQ.executeQuery()) {
                rs.next();
                quoteId = rs.getString(1);
            }
        }
        try (PreparedStatement psItem = conn.prepareStatement(
            "INSERT INTO repair_quote_items(id, quote_id, item_type, name, quantity, unit_price, amount, created_at) " +
            "VALUES (gen_random_uuid(), ?::uuid, 'LABOR', 'Cong sua chua E2E', 1, ?, ?, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '15 minutes')"
        )) {
            psItem.setString(1, quoteId);
            psItem.setLong(2, amount);
            psItem.setLong(3, amount);
            psItem.executeUpdate();
        }
        System.out.print(bookingId);
    }

    private static void setBookingCompletedSecondsAgo(Connection conn, String bookingId, long secondsAgo) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "UPDATE bookings SET completed_at = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 second'), " +
            "updated_at = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 second') " +
            "WHERE id = ?::uuid AND customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')"
        )) {
            ps.setLong(1, secondsAgo);
            ps.setLong(2, secondsAgo);
            ps.setString(3, bookingId);
            int updated = ps.executeUpdate();
            System.out.println("Updated completed_at for booking " + bookingId + " (rows=" + updated + ")");
        }
    }

    private static void countFixtureReviews(Connection conn) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT count(*) FROM reviews WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test')) " +
            "OR provider_id IN (SELECT id FROM provider_profile WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%@motofix.test'))"
        ); ResultSet rs = ps.executeQuery()) {
            if (rs.next()) {
                System.out.println(rs.getLong(1));
            }
        }
    }

    private static void createSecondAdmin(Connection conn) throws Exception {
        String email = "e2e.admin2.phase9@motofix.test";
        HttpClient http = HttpClient.newHttpClient();
        String json = String.format(
            "{\"fullName\":\"E2E Second Admin\",\"email\":\"%s\",\"phone\":\"0909888999\",\"password\":\"%s\"}",
            email, TEST_PASSWORD
        );
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(BASE_URL + "/api/auth/register"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json))
            .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 201) {
            throw new IllegalStateException("Register second admin failed: " + res.statusCode() + " " + res.body());
        }
        assignRoles(conn, email, List.of("ADMIN"), "ADMIN");
        System.out.println("Created second admin: " + email);
    }

    private static void seedPendingProviders(Connection conn, int count) throws Exception {
        String sampleImg = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
        try (PreparedStatement psUser = conn.prepareStatement(
            "INSERT INTO users(id, full_name, email, phone, password_hash, status, \"current_role\", token_version, created_at, updated_at) " +
            "SELECT gen_random_uuid(), ?, ?, ?, u.password_hash, 'active', 'CUSTOMER', 0, " +
            "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh'), (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') " +
            "FROM users u WHERE lower(u.email) = 'e2e.customer.phase1@motofix.test'"
        );
        PreparedStatement psRole = conn.prepareStatement(
            "INSERT INTO user_roles(user_id, role_id) " +
            "SELECT u.id, r.id FROM users u JOIN roles r ON upper(r.name) = 'CUSTOMER' WHERE u.email LIKE 'e2e.pending%.phase9@motofix.test' " +
            "ON CONFLICT DO NOTHING"
        );
        PreparedStatement psProv = conn.prepareStatement(
            "INSERT INTO provider_profile(id, user_id, business_name, id_document_url, business_license_url, address, base_lat, base_lng, service_radius_km, approval_status, is_active, rating_count, created_at, updated_at) " +
            "SELECT gen_random_uuid(), id, ?, ?, NULL, '227 Nguyen Van Cu, Q.5, TP.HCM', 10.7629, 106.6821, 5.0, 'PENDING', FALSE, 0, " +
            "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 minute'), (now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - (? * interval '1 minute') " +
            "FROM users WHERE lower(email) = ?"
        )) {
            for (int i = 1; i <= count; i++) {
                String email = "e2e.pending" + i + ".phase9@motofix.test";
                String phone = String.format("0917%06d", i);
                psUser.setString(1, "Pending Fixture " + i);
                psUser.setString(2, email);
                psUser.setString(3, phone);
                psUser.addBatch();

                psProv.setString(1, String.format("Gara Cho Duyet #%02d", i));
                psProv.setString(2, sampleImg);
                psProv.setInt(3, count - i + 1);
                psProv.setInt(4, count - i + 1);
                psProv.setString(5, email);
                psProv.addBatch();
            }
            psUser.executeBatch();
            psRole.executeUpdate();
            psProv.executeBatch();
        }
        System.out.println("Seeded pending providers (batch): " + count);
    }

    private static void printProviderId(Connection conn, String email) throws Exception {
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT pp.id::text FROM provider_profile pp JOIN users u ON u.id = pp.user_id WHERE lower(u.email) = ?"
        )) {
            ps.setString(1, email.trim().toLowerCase());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    System.out.print(rs.getString(1));
                }
            }
        }
    }

    private static void findPendingPage(Connection conn, String providerId, int pageSize) throws Exception {
        int index = 0;
        try (PreparedStatement ps = conn.prepareStatement(
            "SELECT id::text FROM provider_profile WHERE approval_status = 'PENDING' ORDER BY updated_at DESC, id DESC"
        ); ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                if (providerId.equalsIgnoreCase(rs.getString(1))) {
                    System.out.print(index / Math.max(1, pageSize));
                    return;
                }
                index++;
            }
        }
        System.out.print(-1);
    }
}
