import { expect, test } from 'bun:test';
import { pickReleaseStep } from './pick-release-step.ts';

test.each([
  {
    title: 'finds no release when only other tags have one',
    releases: [{ id: 1, tagName: 'v0.9.0', isDraft: false, assetNames: [] }],
    step: { kind: 'missing' },
  },
  {
    title: 'ignores a draft of the tag',
    releases: [{ id: 4, tagName: 'v1.0.0', isDraft: true, assetNames: [] }],
    step: { kind: 'missing' },
  },
  {
    title: 'uploads both files to a release that holds neither',
    releases: [{ id: 7, tagName: 'v1.0.0', isDraft: false, assetNames: ['notes.txt'] }],
    step: { kind: 'upload', names: ['pepys-host-linux-x64', 'SHA256SUMS'] },
  },
  {
    title: 'uploads only the file that a release lacks',
    releases: [{ id: 7, tagName: 'v1.0.0', isDraft: false, assetNames: ['SHA256SUMS'] }],
    step: { kind: 'upload', names: ['pepys-host-linux-x64'] },
  },
  {
    title: 'leaves a release that holds both files',
    releases: [
      {
        id: 7,
        tagName: 'v1.0.0',
        isDraft: false,
        assetNames: ['pepys-host-linux-x64', 'SHA256SUMS'],
      },
    ],
    step: { kind: 'held' },
  },
])('it $title', (row) => {
  expect(pickReleaseStep(row.releases, 'v1.0.0')).toStrictEqual(row.step);
});
