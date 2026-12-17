import { env } from "../config/env.js";
import { COMMENT_LANGUAGE_CODES } from "../constants/comments.js";
import { ApiError } from "../utils/ApiError.js";

const BLOCKED_METADATA_HOSTS = new Set(["169.254.169.254", "metadata.google.internal", "0.0.0.0"]);

function validateTranslationUrl(apiUrl) {
  let parsed;
  try {
    parsed = new URL(apiUrl);
  } catch {
    throw new ApiError(500, "Invalid translation service configuration");
  }

  const allowedProtocols = env.nodeEnv === "production" ? ["https:"] : ["https:", "http:"];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new ApiError(500, "Unsafe translation provider protocol");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_METADATA_HOSTS.has(hostname) ||
    (env.nodeEnv === "production" &&
      (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"))
  ) {
    throw new ApiError(500, "Unsafe translation provider host");
  }
}

function createLibreTranslateProvider({ apiUrl, apiKey }) {
  return {
    name: "libretranslate",
    isConfigured: () => Boolean(apiUrl),
    async translate({ text, targetLanguage, sourceLanguage = "auto" }) {
      validateTranslationUrl(apiUrl);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      try {
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            q: text,
            source: sourceLanguage || "auto",
            target: targetLanguage,
            format: "text",
            ...(apiKey ? { api_key: apiKey } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new ApiError(502, "Translation provider returned an upstream error");
        }

        const data = await response.json();
        const translatedText =
          typeof data?.translatedText === "string" ? data.translatedText.trim() : "";

        if (!translatedText) {
          throw new ApiError(502, "Translation provider returned an empty translation");
        }

        return {
          translatedText,
          detectedSourceLanguage: data?.detectedLanguage?.language || null,
          provider: "libretranslate",
        };
      } catch (error) {
        if (error instanceof ApiError) {
          throw error;
        }
        throw new ApiError(
          502,
          error?.name === "AbortError"
            ? "Translation request timed out"
            : "Translation service is currently unreachable"
        );
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

function createUnconfiguredProvider() {
  return {
    name: "none",
    isConfigured: () => false,
    async translate() {
      throw new ApiError(
        503,
        "Live translation is not configured on this server. Configure TRANSLATION_PROVIDER and TRANSLATION_API_URL in server/.env to enable external translations.",
        [
          {
            field: "provider",
            message: "No external translation provider configured",
          },
        ]
      );
    },
  };
}

export function createTranslationService(customProvider = null) {
  const provider =
    customProvider && typeof customProvider.translate === "function"
      ? {
          name: customProvider.name || "custom",
          isConfigured:
            typeof customProvider.isConfigured === "function"
              ? customProvider.isConfigured
              : () => true,
          translate: customProvider.translate,
        }
      : env.translation.provider === "libretranslate" && env.translation.apiUrl
        ? createLibreTranslateProvider(env.translation)
        : createUnconfiguredProvider();

  return {
    getProviderStatus() {
      return {
        providerName: provider.name,
        providerConfigured: Boolean(provider.isConfigured()),
      };
    },

    async translateText({ text, targetLanguage, sourceLanguage = "auto" }) {
      if (!COMMENT_LANGUAGE_CODES.includes(targetLanguage)) {
        throw new ApiError(400, "Unsupported target language");
      }

      if (!provider.isConfigured()) {
        return createUnconfiguredProvider().translate();
      }

      const result = await provider.translate({
        text,
        targetLanguage,
        sourceLanguage,
      });

      return {
        translatedText: result.translatedText,
        detectedSourceLanguage: result.detectedSourceLanguage || null,
        provider: result.provider || provider.name,
      };
    },
  };
}
