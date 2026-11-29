// Prompt guidance cannot manufacture native citations or replace validation.
export const NATIVE_SEARCH_CITATION_POLICY_VERSION='native-citation-v1';
export const NATIVE_SEARCH_CITATION_POLICY=[
  '最终回答中的来源事实必须由本次原生网页搜索实际返回的资料支持；有可用且相关的结果时，至少说明一项由该资料直接支持的具体事实。',
  '每项来源事实后紧邻使用 Anthropic 原生网页引用，使最终文本块具有真实的原生 citations；仅在正文列出网址、Markdown 链接、来源名称或手写引用 JSON 均不能替代原生引用。',
  '引用只能对应本次工具实际返回并支持该陈述的来源；不得伪造引用、摘录或 encrypted_index，不得用模型内部知识补全缺失证据。',
  '多个搜索请求中个别结果为空，不影响引用其他请求返回的有效相关资料；没有可用结果、资料不足或无法提供原生引用时，应明确说明限制，不得宣称证据已验证。',
].join('\n');
