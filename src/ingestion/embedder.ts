import { createHash } from "node:crypto";
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { createBedrockRuntimeClient } from "../aws/bedrockClient.js";
import { getConfig } from "../config.js";

export interface Embedder {
  readonly name: string;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

function l2Normalize(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
  return vec.map((x) => x / norm);
}

/** Deterministic hash embedding for CI / offline demos. */
export class FakeEmbedder implements Embedder {
  readonly name = "fake";
  constructor(private readonly dims: number = getConfig().EMBEDDING_DIMS) {}

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.embedOne(text);
  }

  private embedOne(text: string): number[] {
    const out = new Array<number>(this.dims).fill(0);
    const tokens = text.toLowerCase().split(/\W+/).filter(Boolean);
    for (const token of tokens) {
      const digest = createHash("sha256").update(token).digest();
      for (let i = 0; i < this.dims; i++) {
        const b = digest[i % digest.length]!;
        out[i]! += ((b % 257) - 128) / 128;
      }
    }
    if (tokens.length === 0) {
      out[0] = 1;
    }
    return l2Normalize(out);
  }
}

export class BedrockEmbedder implements Embedder {
  readonly name = "bedrock";
  private readonly client: BedrockRuntimeClient;
  private readonly modelId: string;
  private readonly dims: number;

  constructor() {
    const cfg = getConfig();
    this.client = createBedrockRuntimeClient();
    this.modelId = cfg.BEDROCK_EMBED_MODEL_ID;
    this.dims = cfg.EMBEDDING_DIMS;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (const text of texts) {
      vectors.push(await this.invoke(text, "search_document"));
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.invoke(text, "search_query");
  }

  private async invoke(
    text: string,
    inputType: "search_document" | "search_query",
  ): Promise<number[]> {
    const body = {
      texts: [text],
      input_type: inputType,
      embedding_types: ["float"],
    };
    const res = await this.client.send(
      new InvokeModelCommand({
        modelId: this.modelId,
        contentType: "application/json",
        accept: "application/json",
        body: JSON.stringify(body),
      }),
    );
    const json = JSON.parse(new TextDecoder().decode(res.body)) as {
      embeddings?: { float?: number[][] };
      embeddings_float?: number[][];
    };
    const vec =
      json.embeddings?.float?.[0] ?? json.embeddings_float?.[0] ?? null;
    if (!vec || vec.length !== this.dims) {
      throw new Error(
        `Unexpected embedding dims: got ${vec?.length ?? 0}, expected ${this.dims}`,
      );
    }
    return vec;
  }
}

/** Cohere's own API: the same embed-multilingual-v3 model Bedrock hosts. */
export class CohereEmbedder implements Embedder {
  readonly name = "cohere";
  private static readonly BATCH = 96;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly dims: number;

  constructor() {
    const cfg = getConfig();
    if (!cfg.COHERE_API_KEY) {
      throw new Error("COHERE_API_KEY required when EMBEDDER=cohere");
    }
    this.apiKey = cfg.COHERE_API_KEY;
    this.model = cfg.COHERE_EMBED_MODEL;
    this.dims = cfg.EMBEDDING_DIMS;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += CohereEmbedder.BATCH) {
      const batch = texts.slice(i, i + CohereEmbedder.BATCH);
      vectors.push(...(await this.embed(batch, "search_document")));
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vec] = await this.embed([text], "search_query");
    return vec!;
  }

  private async embed(
    texts: string[],
    inputType: "search_document" | "search_query",
  ): Promise<number[][]> {
    const res = await fetch("https://api.cohere.com/v2/embed", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        texts,
        input_type: inputType,
        embedding_types: ["float"],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 500);
      throw new Error(`cohere embed ${res.status}: ${body}`);
    }
    const json = (await res.json()) as { embeddings?: { float?: number[][] } };
    const vectors = json.embeddings?.float ?? [];
    if (
      vectors.length !== texts.length ||
      vectors.some((v) => v.length !== this.dims)
    ) {
      throw new Error(
        `Unexpected embedding shape: got ${vectors.length}x${vectors[0]?.length ?? 0}, expected ${texts.length}x${this.dims}`,
      );
    }
    return vectors;
  }
}

export function createEmbedder(): Embedder {
  const cfg = getConfig();
  if (cfg.EMBEDDER === "bedrock") return new BedrockEmbedder();
  if (cfg.EMBEDDER === "cohere") return new CohereEmbedder();
  return new FakeEmbedder(cfg.EMBEDDING_DIMS);
}
