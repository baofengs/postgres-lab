import assert from 'node:assert/strict'

// Check observable outcomes that a "no SQL error" test alone would miss.
export function verify(id, i, { results, files }, major = 17) {
  const rows = results.filter((r) => r.fields.length).map((r) => r.rows)
  switch (id + '/' + (i + 1)) {
    case '1/0':
      assert.deepEqual(rows[1], [['5', 'hello, postgres']])
      assert.equal(rows[3][0][0].split('.')[0], String(major))
      break
    case '6/1':
      assert.deepEqual(rows[0].map((r) => r[0]).sort(), ['101', '102', '103'])
      break
    case '12/1':
      assert.deepEqual(rows[0][0], ['1', '1', '3'])
      break
    case '23/1':
      assert.deepEqual(
        rows[1].map((row) => row[1]),
        ['login', 'logout'],
      )
      assert.match(results.find((r) => r.command === 'psql').text, /events_example/)
      break
    case '46/1':
      assert.deepEqual(
        results.filter((r) => r.fields.length).map((r) => [r.session, r.rows[0][1]]),
        [
          ['A', 'x'],
          ['B', 'a'],
          ['B', 'x'],
        ],
      )
      break
    case '47/2':
      assert.ok(results.find((r) => r.command === 'ERROR 23505'))
      assert.deepEqual(rows.at(-1), [['1'], ['2'], ['3'], ['4']])
      break
    case '49/2':
      assert.deepEqual(
        rows.map((r) => r[0][2]),
        ['0', '2'],
      )
      break
    case '54/1':
      assert.deepEqual(rows, [[[null]], [['8']]])
      break
    case '54/2':
      assert.match(results.at(-1).text, /TABLE DATA public fruits/)
      break
    case '54/3':
      assert.deepEqual(rows, [
        [
          ['id', 'integer'],
          ['name', 'text'],
        ],
        [['0']],
      ])
      break
    case '55/1':
      assert.deepEqual(rows, [[['fruit_reader', '8']], [['false']], [['8']]])
      break
    case '55/2':
      assert.deepEqual(rows, [[['1', 'acme', '15']], [['2', 'globex', '36']]])
      break
    case '56/3':
      assert.match(files['out.txt'], /elderberry/)
      break
    case '57/1':
      assert.deepEqual(rows[0], [['8', '8']])
      assert.match(files['out.csv'], /^id,name\n1,apple/)
      assert.equal(rows[1].length, 8)
      break
    default:
      return false
  }
  return true
}
