// Short lessons. "drill" lists the notes to find on the keyboard, checked by the microphone.
export const LESSONS = [
  { id: 'setup', title: 'Set up your Yamaha PSR-E383', who: 'Start here', body: [
    'Place the iPad on the music rest, just above the keys.',
    'Do not plug in headphones: the iPad has to hear the keyboard speakers.',
    'Choose a Grand Piano voice and switch the style (auto accompaniment), dual and split off.',
    'Leave Transpose at 0 and tuning at its default (440 Hz).',
    'Set the keyboard volume to about half, then open Settings → Microphone check and play middle C.',
  ] },
  { id: 'posture', title: 'Sit and hold your hands', who: 'Beginner', body: [
    'Sit in front of middle C with your elbows level with the keys.',
    'Round your fingers as if holding a small ball. Play with the fingertips.',
    'Finger numbers are the same for both hands: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger.',
  ] },
  { id: 'middlec', title: 'Find middle C and D', who: 'Beginner', body: [
    'Keys come in groups of two and three black keys.',
    'C is the white key just left of any group of two. Middle C is the one nearest the centre of your keyboard.',
  ], drill: [60, 62, 60, 62, 62, 60] },
  { id: 'five', title: 'Five-finger position: C D E F G', who: 'Beginner', body: [
    'Right thumb on middle C, one finger per white key up to G.',
    'Keep every finger on its own key and move only that finger.',
  ], drill: [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 64, 60] },
  { id: 'left', title: 'Left hand: bass notes', who: 'Beginner', body: [
    'Left little finger (5) on the C below middle C, thumb on G.',
    'Easy songs use one bass note per bar, mostly C, F and G.',
  ], drill: [48, 55, 48, 53, 55, 48] },
  { id: 'rhythm', title: 'Count the beat', who: 'Both', body: [
    'In 4/4 count 1 2 3 4 evenly. A quarter note gets one count, a half note two, a whole note four.',
    'Two eighth notes share one count: say "1 and".',
    'Use Play along with the metronome at 60% speed before going faster.',
  ] },
  { id: 'chords', title: 'Chords C, F and G', who: 'Intermediate', body: [
    'A chord is notes played together. C = C E G, F = F A C, G = G B D.',
    'Play each note in turn first, then press them together.',
  ], drill: [60, 64, 67, [60, 64, 67], 65, 69, 72, [65, 69, 72], 67, 71, 74, [67, 71, 74]] },
  { id: 'scale', title: 'C major scale with thumb under', who: 'Intermediate', body: [
    'Right hand fingers going up: 1 2 3, tuck the thumb under, then 1 2 3 4 5.',
    'Coming down: 5 4 3 2 1, then cross finger 3 over the thumb.',
  ], drill: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60] },
  { id: 'dynamics', title: 'Soft and loud', who: 'Intermediate', body: [
    'Your keyboard responds to touch. p means soft, mf medium loud, f loud.',
    'Let the melody sing a little louder than the left hand.',
    'The Ped mark asks you to lift and press the sustain pedal at each chord change, if you have one.',
  ] },
];
