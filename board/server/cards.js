// The cards every game starts with, in the order the work happens.
// `gate: true` marks the points where only the designer can say "go on".
export const CARDS = [
  { id: 'idea', stage: 'Idea', title: 'The idea', gate: false,
    hint: 'One rough sentence is enough. Drop photos here for mood, places, colours or characters.' },
  { id: 'story', stage: 'Design', title: 'Story', gate: false, hint: 'Who are you, where are you, what went wrong?' },
  { id: 'loop', stage: 'Design', title: 'Gameplay loop', gate: true,
    hint: 'What the player does again and again, why it gets harder, how you win and lose.' },
  { id: 'controls', stage: 'Design', title: 'Controls and camera', gate: false, hint: 'Keys, mouse or touch. Where the camera is.' },
  { id: 'style', stage: 'Design', title: 'The look', gate: false,
    hint: '2D or 3D. Pixel art, PS1, cartoon, painted, clean shapes. Photos and pictures of other games help.' },
  { id: 'fun', stage: 'Game and level design', title: 'What makes it fun', gate: false,
    hint: 'The decisions, the feeling and the way forward. Written by the game designer agent.' },
  { id: 'level', stage: 'Game and level design', title: 'The map or plan', gate: true,
    hint: 'A place seen from above, or the order of rounds and waves. Approve this and Claude builds it.' },
  { id: 'rough', stage: 'Rough version', title: 'Is it fun?', gate: true,
    hint: 'A playable version with plain shapes. Judge the fun, not the looks.' },
  { id: 'world', stage: 'Look and sound', title: 'World', gate: false, hint: 'The environment: places, light, colours, weather.' },
  { id: 'characters', stage: 'Look and sound', title: 'Characters and objects', gate: false, hint: 'Everyone and everything you meet.' },
  { id: 'sound', stage: 'Look and sound', title: 'Music and effects', gate: false, hint: 'Press play on each one.' },
  { id: 'look', stage: 'Look and sound', title: 'Does it look and sound right?', gate: true,
    hint: 'Approve this when world, characters and sound fit together.' },
  { id: 'settings', stage: 'Settings', title: 'Settings', gate: false, hint: 'Move a slider while the game runs. It changes at once.' },
  { id: 'decisions', stage: 'Decisions', title: 'Small decisions Claude made', gate: false, hint: 'Overrule any of them with a note.' },
  { id: 'final', stage: 'Final build', title: 'Final build', gate: true, hint: 'Play it start to end.' },
];

export const STATUSES = ['empty', 'draft', 'review', 'changes', 'approved'];
