const fs = require('node:fs');
const parse = new Function(fs.readFileSync('web/subs.js', 'utf8') + ';return parseSubs')();
const assert = require('node:assert/strict');
const sample = '00:01.000 --> 00:03.000\n';
assert.deepEqual(parse('WEBVTT\n\nNOTE\n'+sample+'ignore\n\n'+sample+'<v.one Аня>Привет').cues.map(c=>c.body), ['Привет']);
assert.deepEqual(parse('WEBVTT\n\n'+sample+'<v.one Аня>Привет\n<v Борис>Пока').names, ['Аня','Борис']);
assert.equal(parse('1\n'+sample+'Dialogue: Hello').cues[0].body,'Dialogue: Hello');
assert.equal(parse(sample+'Пример {x}').cues[0].body,'Пример {x}');
assert.equal(parse('Dialogue: 0,0:00:01.00,0:00:03.00,Default,Лис,0,0,0,,{\\i1}Да, привет').cues[0].body,'Да, привет');
