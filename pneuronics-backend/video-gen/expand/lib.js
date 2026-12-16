// Shared strings and tiny helpers for topic files.
module.exports = {
  NOTE_EN: 'Illustrative sketch of the pattern, written for teaching. It is not a runnable lab and no output is claimed.',
  NOTE_KN: 'ಮಾದರಿಯನ್ನು ಕಲಿಸಲು ಬರೆದ ಉದಾಹರಣೆ ಸ್ಕೆಚ್. ಇದು ಚಲಾಯಿಸಬಹುದಾದ lab ಅಲ್ಲ ಮತ್ತು ಯಾವುದೇ output ಹೇಳಿಕೊಳ್ಳುವುದಿಲ್ಲ.',
  // quiz question helper: correct answer is always the first option (index 0) as in the pilot
  Q: (q, qKn, opts, optsKn) => ({ q, qKn, opts, optsKn, correct: 0 }),
};
