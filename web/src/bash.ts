// Bash for highlight.js, after its own grammar (highlight.js 11, lib/languages/bash.js, BSD-3-Clause).
// The same keywords, strings, variables, substitutions, here-docs and comments, but only the shell's
// own built-in commands are coloured: the stock grammar also lists a few hundred programs (coreutils
// and more), so every command on a line was coloured alike. Programs show in the plain text colour.
import type { HLJSApi, Language } from "highlight.js";

// https://www.gnu.org/software/bash/manual/html_node/Shell-Builtin-Commands.html
const SHELL_BUILT_INS = [
  "break", "cd", "continue", "eval", "exec", "exit", "export", "getopts", "hash", "pwd", "readonly",
  "return", "shift", "test", "times", "trap", "umask", "unset",
];
const BASH_BUILT_INS = [
  "alias", "bind", "builtin", "caller", "command", "declare", "echo", "enable", "help", "let", "local",
  "logout", "mapfile", "printf", "read", "readarray", "source", "type", "typeset", "ulimit", "unalias",
  "set", "shopt",
];
const ZSH_BUILT_INS = [
  "autoload", "bg", "bindkey", "bye", "cap", "chdir", "clone", "comparguments", "compcall", "compctl",
  "compdescribe", "compfiles", "compgroups", "compquote", "comptags", "comptry", "compvalues", "dirs",
  "disable", "disown", "echotc", "echoti", "emulate", "fc", "fg", "float", "functions", "getcap",
  "getln", "history", "integer", "jobs", "kill", "limit", "log", "noglob", "popd", "print", "pushd",
  "pushln", "rehash", "sched", "setcap", "setopt", "stat", "suspend", "ttyctl", "unfunction", "unhash",
  "unlimit", "unsetopt", "vared", "wait", "whence", "where", "which", "zcompile", "zformat", "zftp",
  "zle", "zmodload", "zparseopts", "zprof", "zpty", "zregexparse", "zsocket", "zstyle", "ztcp",
];

export default function bash(hljs: HLJSApi): Language {
  const regex = hljs.regex;
  const VAR: any = {};
  const BRACED_VAR = {
    begin: /\$\{/,
    end: /\}/,
    contains: ["self", { begin: /:-/, contains: [VAR] }],
  };
  Object.assign(VAR, {
    className: "variable",
    variants: [{ begin: regex.concat(/\$[\w\d#@][\w\d_]*/, `(?![\\w\\d])(?![$])`) }, BRACED_VAR],
  });
  const SUBST: any = { className: "subst", begin: /\$\(/, end: /\)/, contains: [hljs.BACKSLASH_ESCAPE] };
  const COMMENT = hljs.inherit((hljs.COMMENT as any)(), { match: [/(^|\s)/, /#.*$/], scope: { 2: "comment" } });
  const HERE_DOC = {
    begin: /<<-?\s*(?=\w+)/,
    starts: { contains: [hljs.END_SAME_AS_BEGIN({ begin: /(\w+)/, end: /(\w+)/, className: "string" })] },
  };
  const QUOTE_STRING = { className: "string", begin: /"/, end: /"/, contains: [hljs.BACKSLASH_ESCAPE, VAR, SUBST] };
  SUBST.contains.push(QUOTE_STRING);
  const ARITHMETIC = {
    begin: /\$?\(\(/,
    end: /\)\)/,
    contains: [{ begin: /\d+#[0-9a-f]+/, className: "number" }, hljs.NUMBER_MODE, VAR],
  };
  const KNOWN_SHEBANG = hljs.SHEBANG({ binary: "(fish|bash|zsh|sh|csh|ksh|tcsh|dash|scsh)", relevance: 10 });
  const FUNCTION = {
    className: "function",
    begin: /\w[\w\d_]*\s*\(\s*\)\s*\{/,
    returnBegin: true,
    contains: [hljs.inherit(hljs.TITLE_MODE, { begin: /\w[\w\d_]*/ })],
    relevance: 0,
  };
  return {
    name: "Bash",
    aliases: ["sh", "zsh"],
    keywords: {
      $pattern: /\b[a-z][a-z0-9._-]+\b/,
      keyword: ["if", "then", "else", "elif", "fi", "time", "for", "while", "until", "in", "do", "done",
        "case", "esac", "coproc", "function", "select"],
      literal: ["true", "false"],
      built_in: [...SHELL_BUILT_INS, ...BASH_BUILT_INS, ...ZSH_BUILT_INS],
    },
    contains: [
      KNOWN_SHEBANG,
      hljs.SHEBANG(),
      FUNCTION,
      ARITHMETIC,
      COMMENT,
      HERE_DOC,
      // Paths, so a keyword inside one (/usr/bin/time) is not coloured.
      { match: /(\/[a-z._-]+)+/ },
      QUOTE_STRING,
      { match: /\\"/ },
      { className: "string", begin: /'/, end: /'/ },
      { match: /\\'/ },
      VAR,
    ],
  };
}
