import test from 'node:test';
import assert from 'node:assert/strict';

import { cppTokenLines, tokenizeCpp } from '../../src/web/cpp-highlight.js';
import { renderCppLines } from '../../src/web/html.js';

test('C++ block comments retain blank lines and stop before the next keyword', () => {
  const lines = cppTokenLines('/* int\n\nreturn */break;');
  assert.deepEqual(lines, [
    [{ kind: 'comment', text: '/* int' }],
    [],
    [
      { kind: 'comment', text: 'return */' },
      { kind: 'keyword', text: 'break' },
      { kind: '', text: ';' },
    ],
  ]);
});

test('an unfinished block comment in the editor continues through the end of the draft', () => {
  const draft = '/* draft\nint x;\n';
  assert.deepEqual(tokenizeCpp(draft), [{ kind: 'comment', text: draft }]);
});

test('C++ raw strings keep quotes, comment markers and unmatched delimiters as text', () => {
  const literal = 'R"tag(// "int"\n/* )other" */)tag"';
  assert.deepEqual(tokenizeCpp(literal + '; return 1;'), [
    { kind: 'string', text: literal },
    { kind: '', text: '; ' },
    { kind: 'keyword', text: 'return' },
    { kind: '', text: ' ' },
    { kind: 'number', text: '1' },
    { kind: '', text: ';' },
  ]);
  assert.deepEqual(cppTokenLines(literal), [
    [{ kind: 'string', text: 'R"tag(// "int"' }],
    [{ kind: 'string', text: '/* )other" */)tag"' }],
  ]);
});

test('C++ HTML rendering escapes both plain text and highlighted tokens on their source lines', () => {
  const source = '<script>x</script>\r\n\r\n// <script>&\r\n"<script>"\r\n';
  assert.deepEqual(renderCppLines(source), [
    '&lt;script&gt;x&lt;/script&gt;',
    '',
    '<span class="cpp-comment">// &lt;script&gt;&amp;</span>',
    '<span class="cpp-string">&quot;&lt;script&gt;&quot;</span>',
  ]);
});
