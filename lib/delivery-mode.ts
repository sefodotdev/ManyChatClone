export function deliveryMode(
  env: Record<string, string | undefined> = process.env,
) {
  const environment = env.APP_ENVIRONMENT || "unconfigured";
  const enabled =
    env.DELIVERY_MODE === "live" &&
    (environment === "production" ||
      (environment === "development" &&
        env.ALLOW_DEVELOPMENT_DELIVERY === "true"));
  return {
    enabled,
    environment,
    developmentTesting: enabled && environment === "development",
  };
}
