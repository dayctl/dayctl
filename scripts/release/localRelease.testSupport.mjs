export const sha = "a".repeat(40);
export const tag = "v1.2.3";
export const answers = (args) => {
  const text = args.join(" ");
  if (text.includes("permissions")) return "true";
  if (text.includes("MICROSOFT_OAUTH_CLIENT_ID")) return "microsoft-id";
  return text.includes("GOOGLE_OAUTH_CLIENT_ID") ? "production-id" : "token";
};

export const draft = {
  id: 5,
  draft: true,
  prerelease: false,
  tag_name: tag,
  body: "n",
  assets: [],
};
