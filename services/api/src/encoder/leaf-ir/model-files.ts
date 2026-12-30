export interface ModelFile {
  // the path in the model folder
  readonly name: string;
  readonly url: string;
  readonly sha256: string;
}

const revision = '4262131b32c3182bd06e67e92ae69d7bd66e0c5c';
const base = `https://huggingface.co/MongoDB/mdbr-leaf-ir/resolve/${revision}`;

// An update changes the revision and each checksum together, after checking each large file against
// the SHA-256 that Hugging Face lists for it.
export const modelFiles: readonly ModelFile[] = [
  {
    name: 'onnx/model_quantized.onnx',
    url: `${base}/onnx/model_quantized.onnx`,
    sha256: '8c08cb4ecc00bad721b117a85738c537ceb9b85b3eedc52d9c6906fddaa55718',
  },
  {
    name: 'onnx/model_quantized.onnx_data',
    url: `${base}/onnx/model_quantized.onnx_data`,
    sha256: 'e77ea96a124230e23e5bac8e26c3ffe5410154973d8635673fa0220b06c13f8b',
  },
  {
    name: 'tokenizer.json',
    url: `${base}/tokenizer.json`,
    sha256: 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  },
  {
    name: 'tokenizer_config.json',
    url: `${base}/tokenizer_config.json`,
    sha256: '46ac231e9b955a8af80fc7f23a0ecc65b524f1df84a02c2c82cbca354fb207b4',
  },
];
