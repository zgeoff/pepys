// Turns a text into a vector whose nearness to another says how alike the two mean. Every vector is
// unit length.
export interface Encoder {
  // changes with the model's files and with any rule that shapes a record's vector
  readonly id: string;
  readonly encodeQuery: (text: string) => Promise<Float32Array>;
  readonly encodeRecord: (title: string, body: string) => Promise<Float32Array>;
  readonly close: () => Promise<void>;
}
