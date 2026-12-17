// The one place for deploy-specific values. No keys belong in the frontend.
export const API_BASE = location.hostname === "localhost" ? "http://localhost:8787" : "https://api.truthtraceai.site";
export const FEEDBACK_EMAIL = "feedback@example.com"; // placeholder
