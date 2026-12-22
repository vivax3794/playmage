/** English for the "What this client changes" page, which loads with the page. */
export default {
  'changes.back': 'Back',
  'changes.title': 'What this client changes',
  'changes.lede': 'This is a fork of Playmat\'s web client. It plays on Playmat\'s servers like the usual client; what it changes is how the game looks and how much of it plays itself.',
  'changes.ai': 'Written by AI',
  'changes.ai.text': 'Every line of this fork was written by an AI (Claude). Its maintainer plays it, checks what it does, and looks over some of the design choices, but doesn\'t read the code line by line.',
  'changes.before': 'Playmat',
  'changes.after': 'This client',
  // the slider over a before/after picture
  'changes.compare': 'Compare {title}: Playmat on the left, this client on the right',

  'changes.board': 'The battlefield',
  'changes.board.faces': 'Permanents as their art',
  'changes.board.faces.text': 'A permanent shows its art, name and colour instead of the whole card shrunk down. The whole card is in the zoom.',
  'changes.board.boxes': 'One number in the corner',
  'changes.board.faces.caption': 'Three Saga creatures and their Knight tokens',
  'changes.board.boxes.text': 'A planeswalker\'s loyalty, a battle\'s defense and a Saga\'s chapter each have a box of their own. A walker that is also a creature shows its loyalty above its power and toughness.',
  'changes.board.boxes.walker': 'Two Gideons that are creatures',
  'changes.board.boxes.battle': 'A battle with 3 defense',
  'changes.board.boxes.saga': 'History of Benalia on its second chapter',
  'changes.board.text': 'Rules text as printed',
  'changes.board.text.text': 'Saga chapters and loyalty costs sit in the margin, reminder text is in italics and a modal spell\'s modes are bullets. What the server says about a permanent\'s situation ("Protected by …", "Chosen color: …") is listed apart from its rules.',
  'changes.board.tokens': 'Tokens say so',
  'changes.board.tokens.text': 'The zoom of a token says it\'s a token, and a token copy that it\'s a copy.',

  'changes.stack': 'The stack',
  'changes.stack.column.text': 'The stack is a column of name bars, newest on top. An ability is drawn on its source card, a modal spell shows only the modes chosen, and arrows point at each object\'s targets. Pointing at an object pulls its targets out of their piles on the battlefield.',
  'changes.stack.resolve.text': 'Resolve stack passes until the stack is empty or an opponent does something, as Arena\'s Resolve all does. It can also start by itself when only your own triggers are on the stack.',

  'changes.mana': 'Paying mana',
  'changes.mana.plan.text': 'Auto-pay plans the whole payment: no mana wasted, as few sources as it can, plain lands before utility ones, and sacrifices last. It pays the same way Arena does in 183 recorded Arena payments.',
  'changes.mana.restricted.text': 'A source whose mana is restricted (Eldrazi Temple) is tried, and the deck remembers what it can pay for.',
  'changes.mana.preview.text': 'Pointing at a card you can cast marks the lands auto-pay would tap.',

  'changes.choices': 'Triggers and choices',
  'changes.choices.order.text': 'A deck keeps the order you put its triggers in, and you can arrange it as cards in the deck\'s Saved answers.',
  'changes.choices.library.text': 'Scry, surveil and putting cards back in any order happen in one panel: drag the cards to the top or bottom of your library.',
  'changes.choices.remember.text': 'A replacement effect\'s choice can be remembered for the rest of the game.',
  'changes.choices.control.text': 'Every answer the client saves for a deck is listed in the deck\'s Saved answers, where it can be removed, and Full Control turns them all off.',
} as const;
