const ADJECTIVES = [
  "Quantum", "Turbo", "Sparse", "Neural", "Latent", "Recursive", "Async", "Stochastic",
  "Gradient", "Fuzzy", "Vector", "Agentic", "Hyper", "Tensor", "Lazy", "Eager",
  "Cosmic", "Pixel", "Binary", "Cached", "Streaming", "Fine-Tuned", "Zero-Shot", "Few-Shot",
  "Multimodal", "Embedded", "Atomic", "Parallel", "Synthetic", "Lucid", "Rapid", "Silent",
  "Frontier", "Open-Source", "Distilled", "Quantized", "Elastic", "Serverless", "Realtime", "Prompted",
];

const NOUNS = [
  "Llama", "Transformer", "Otter", "Falcon", "Panda", "Kernel", "Token", "Neuron",
  "Agent", "Compiler", "Raccoon", "Octopus", "Router", "Gopher", "Dolphin", "Phoenix",
  "Penguin", "Badger", "Fox", "Owl", "Lemur", "Narwhal", "Mantis", "Yak",
  "Capybara", "Walrus", "Koala", "Heron", "Lynx", "Orca", "Tapir", "Wombat",
  "Embedding", "Shard", "Daemon", "Pipeline", "Cursor", "Lambda", "Vortex", "Sprite",
];

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

/** e.g. "Quantum Llama"; with a suffix once plain names keep colliding: "Quantum Llama 42". */
export function generateUsername(withSuffix = false): string {
  const base = `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
  return withSuffix ? `${base} ${Math.floor(Math.random() * 90) + 10}` : base;
}
