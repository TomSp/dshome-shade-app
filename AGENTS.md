# Repository instructions

Keep [specs/spec.md](specs/spec.md) current. Update it in the same change when user-visible behavior, supported capabilities, Android configuration, or the build or release workflow changes. Check the description against the implementation and distinguish planned features from available ones.

Route app HTTP requests through the [shared HTTP client](src/network/http.ts) with the [error popup presenter](src/network/httpAlert.ts). Use the same popup for failed connections, HTTP error statuses, and API error responses, including requests started outside a screen.

Every API request must have automated tests that use realistic example responses for at least one success case and one failure case. Assert that the app handles both responses as expected. Use synthetic values for credentials and tokens in the examples.
