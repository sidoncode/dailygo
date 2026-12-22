/** Demo mode: no login, no backend. All data lives in this browser's localStorage. */
export const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
export const DEMO_USER = { id: "demo-user", email: "demo@dailygo.app" };
