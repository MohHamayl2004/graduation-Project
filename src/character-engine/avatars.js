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
  male: { id: 'male', label: 'Legacy teacher', url: new URL('../assets/images/male.glb', import.meta.url).href, adapter: 'bip01', height: 1.7 },
  female: { id: 'female', label: 'Compatibility test avatar', url: new URL('../assets/images/female.glb', import.meta.url).href, adapter: 'bip01', height: 1.7 },
};
