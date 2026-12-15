export const AVATARS = {
  teacher: {
    id: 'teacher', label: 'NIPRAS teacher',
    url: new URL('../assets/images/nipras-teacher.glb', import.meta.url).href,
    adapter: 'standard', height: 1.7,
    calibration: {
      upperBody: true,
      clips: {
        idle: 'Idle', listening: 'Listen', thinking: 'Listen', greeting: 'Encourage',
        speaking: 'Explain', explaining: 'Explain', pointing: 'Point',
        encouraging: 'Encourage', celebrating: 'Encourage',
        talking_left_hand: 'Explain', talking_right_hand: 'Explain', switching_hands: 'Explain',
      },
    },
  },
};
