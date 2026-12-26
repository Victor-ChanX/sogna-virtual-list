export interface ChatLabels {
  openImage: (name: string, position: number, total: number) => string;
  image: string;
  imageFailed: string;
  close: string;
  previous: string;
  next: string;
  download: string;
  openFile: (name: string) => string;
  downloadFile: (name: string) => string;
  fileFailed: string;
  uploading: string;
  uploadFailed: string;
  retry: string;
  remove: string;
  table: string;
  showAllRows: (count: number) => string;
  showFewerRows: string;
  copyTable: string;
  copied: string;
  copyFailed: string;
  actionFailed: string;
  submit: string;
  submitting: string;
  submitted: string;
  submitFailed: string;
  decline: string;
  declined: string;
  cancelled: string;
  openSite: (host: string) => string;
  choose: string;
  required: string;
  invalidEmail: string;
  invalidNumber: string;
  min: (min: number) => string;
  max: (max: number) => string;
  invalidUrl: string;
  wholeNumber: string;
  minLength: (min: number) => string;
  maxLength: (max: number) => string;
  minItems: (min: number) => string;
  maxItems: (max: number) => string;
  app: string;
  audio: string;
  loading: string;
  unsupported: string;
  failed: string;
}

export const enLabels: ChatLabels = {
  openImage: (name, position, total) =>
    total > 1 ? `Open ${name} (${position} of ${total})` : `Open ${name}`,
  image: "image",
  imageFailed: "Image didn't load. Select to retry",
  close: "Close",
  previous: "Previous image",
  next: "Next image",
  download: "Download",
  openFile: (name) => `Open ${name}`,
  downloadFile: (name) => `Download ${name}`,
  fileFailed: "Couldn't open the file. Try again",
  uploading: "Uploading",
  uploadFailed: "Upload failed",
  retry: "Retry",
  remove: "Remove",
  table: "Table",
  showAllRows: (count) => `Show all ${count} rows`,
  showFewerRows: "Show fewer rows",
  copyTable: "Copy table",
  copied: "Copied",
  copyFailed: "Couldn't copy",
  actionFailed: "That didn't go through. Try again",
  submit: "Submit",
  submitting: "Submitting…",
  submitted: "Submitted",
  submitFailed: "Couldn't submit. Your answers are kept; try again",
  decline: "Decline",
  declined: "Declined",
  cancelled: "Cancelled",
  openSite: (host) => `Open ${host}`,
  choose: "Choose…",
  required: "Fill in this field",
  invalidEmail: "Enter an email address",
  invalidNumber: "Enter a number",
  min: (min) => `Enter ${min} or more`,
  max: (max) => `Enter ${max} or less`,
  invalidUrl: "Enter a full address, starting with https://",
  wholeNumber: "Enter a whole number",
  minLength: (min) => `Enter at least ${min} characters`,
  maxLength: (max) => `Enter at most ${max} characters`,
  minItems: (min) => `Choose at least ${min}`,
  maxItems: (max) => `Choose at most ${max}`,
  app: "Interactive content",
  audio: "Audio",
  loading: "Loading…",
  unsupported: "This content can't be shown here",
  failed: "This content couldn't be shown",
};

export const zhLabels: ChatLabels = {
  openImage: (name, position, total) =>
    total > 1 ? `打开${name}（第 ${position} 张，共 ${total} 张）` : `打开${name}`,
  image: "图片",
  imageFailed: "图片加载失败，点击重试",
  close: "关闭",
  previous: "上一张",
  next: "下一张",
  download: "下载",
  openFile: (name) => `打开 ${name}`,
  downloadFile: (name) => `下载 ${name}`,
  fileFailed: "文件打不开，请重试",
  uploading: "上传中",
  uploadFailed: "上传失败",
  retry: "重试",
  remove: "移除",
  table: "表格",
  showAllRows: (count) => `展开全部 ${count} 行`,
  showFewerRows: "收起",
  copyTable: "复制表格",
  copied: "已复制",
  copyFailed: "复制失败",
  actionFailed: "操作没有成功，请重试",
  submit: "提交",
  submitting: "提交中…",
  submitted: "已提交",
  submitFailed: "提交失败，填写的内容已保留，请重试",
  decline: "拒绝",
  declined: "已拒绝",
  cancelled: "已取消",
  openSite: (host) => `打开 ${host}`,
  choose: "请选择…",
  required: "请填写此项",
  invalidEmail: "请输入邮箱地址",
  invalidNumber: "请输入数字",
  min: (min) => `不能小于 ${min}`,
  max: (max) => `不能大于 ${max}`,
  invalidUrl: "请输入完整网址，以 https:// 开头",
  wholeNumber: "请输入整数",
  minLength: (min) => `至少输入 ${min} 个字`,
  maxLength: (max) => `最多输入 ${max} 个字`,
  minItems: (min) => `至少选择 ${min} 项`,
  maxItems: (max) => `最多选择 ${max} 项`,
  app: "交互内容",
  audio: "音频",
  loading: "加载中…",
  unsupported: "暂不支持显示此内容",
  failed: "此内容无法显示",
};
