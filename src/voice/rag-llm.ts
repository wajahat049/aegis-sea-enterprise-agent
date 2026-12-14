/**
 * Placeholder LLM so AgentSession will schedule pipeline replies.
 *
 * LiveKit Agents JS silently skips reply generation when `session.llm` is
 * undefined — even if `llmNode` is overridden. This stub satisfies
 * `instanceof LLM`; the real answer comes from the agent's custom llmNode
 * (RBAC chat pipeline) and never calls `chat()`.
 */
import {
  llm,
  type APIConnectOptions,
  type ChatContext,
  type ToolChoice,
  type ToolContextLike,
} from "@livekit/agents";

export class RagPlaceholderLLM extends llm.LLM {
  label(): string {
    return "aegis-rag-placeholder";
  }

  override get model(): string {
    return "aegis-rag-pipeline";
  }

  override get provider(): string {
    return "aegis";
  }

  chat({
    chatCtx,
    toolCtx,
    connOptions,
  }: {
    chatCtx: ChatContext;
    toolCtx?: ToolContextLike;
    connOptions?: APIConnectOptions;
    parallelToolCalls?: boolean;
    toolChoice?: ToolChoice;
    extraKwargs?: Record<string, unknown>;
  }): llm.LLMStream {
    return new RagPlaceholderStream(this, {
      chatCtx,
      toolCtx,
      connOptions: connOptions ?? {
        maxRetry: 0,
        retryIntervalMs: 0,
        timeoutMs: 1,
      },
    });
  }
}

class RagPlaceholderStream extends llm.LLMStream {
  protected async run(): Promise<void> {
    throw new Error(
      "RagPlaceholderLLM.chat() was invoked; the agent must override llmNode to run the RAG pipeline",
    );
  }
}
