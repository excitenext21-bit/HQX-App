// Happiness Samurai / GoFit Mobile App Unified Data Model
// Using actual assets from /app.happinesssamurai.com/images/

const APP_DATA = {
  goals: [
    { id: 1, title: "Build Muscle", image: "goal_1516827131.jpg" },
    { id: 2, title: "Lose Weight", image: "goal_1516827137.jpg" },
    { id: 3, title: "Stay Fit & Agile", image: "goal_1516827143.jpg" },
    { id: 4, title: "Samurai Mind & Body", image: "goal_1517335949.jpg" }
  ],

  levels: [
    { id: 1, title: "Beginner", image: "level_1516827206.jpg" },
    { id: 2, title: "Intermediate", image: "level_1516827220.jpg" },
    { id: 3, title: "Advanced", image: "level_1516827226.jpg" },
    { id: 4, title: "Master Samurai", image: "level_1517336508.jpg" }
  ],

  bodyparts: [
    { id: 1, title: "Chest", image: "bodypart_1517097822.png", count: 8 },
    { id: 2, title: "Back", image: "bodypart_1517097903.jpg", count: 7 },
    { id: 3, title: "Arms & Biceps", image: "bodypart_1517097991.jpg", count: 9 },
    { id: 4, title: "Shoulders", image: "bodypart_1517098045.jpg", count: 6 },
    { id: 5, title: "Abs & Core", image: "bodypart_1517098193.jpg", count: 10 },
    { id: 6, title: "Legs & Glutes", image: "bodypart_1517098401.jpg", count: 8 },
    { id: 7, title: "Calves", image: "bodypart_1517098824.jpg", count: 4 },
    { id: 8, title: "Full Body", image: "bodypart_1519938334.jpg", count: 12 }
  ],

  equipments: [
    { id: 1, title: "Barbell", image: "equipment_1516827061.png" },
    { id: 2, title: "Dumbbells", image: "equipment_1516827067.png" },
    { id: 3, title: "Cable Machine", image: "equipment_1517102439.png" },
    { id: 4, title: "Bodyweight", image: "equipment_1517248382.png" },
    { id: 5, title: "Kettlebell", image: "equipment_1517248454.png" },
    { id: 6, title: "Resistance Bands", image: "equipment_1517248460.png" }
  ],

  workouts: [
    {
      id: 1,
      title: "Morning Ikigai Awakening",
      description: "Gentle yet empowering mobility, breathwork, and full-body activation to align your mindset and physical energy for the day.",
      goal: "Samurai Mind & Body",
      level: "Beginner",
      duration: "20 Min",
      calories: "160 kcal",
      image: "hero-1.jpg",
      exerciseIds: [9, 5, 12]
    },
    {
      id: 2,
      title: "Warrior Full Body Strength",
      description: "Comprehensive compound movements designed to build functional muscle density, posture, and core stamina.",
      goal: "Build Muscle",
      level: "Intermediate",
      duration: "45 Min",
      calories: "380 kcal",
      image: "hero-2.jpg",
      exerciseIds: [1, 8, 4, 2]
    },
    {
      id: 3,
      title: "High-Energy Samurai Cardio",
      description: "Heart-pounding interval circuits to ignite calorie burn, boost dopamine, and cultivate unwavering discipline.",
      goal: "Lose Weight",
      level: "Intermediate",
      duration: "30 Min",
      calories: "320 kcal",
      image: "hero-3.jpg",
      exerciseIds: [10, 3, 7]
    },
    {
      id: 4,
      title: "Iron Core & Balance Flow",
      description: "Targeted abdominal, oblique, and lower back stability training for posture like a steadfast Samurai.",
      goal: "Stay Fit & Agile",
      level: "Beginner",
      duration: "25 Min",
      calories: "210 kcal",
      image: "hero-4.jpg",
      exerciseIds: [11, 6, 3]
    },
    {
      id: 5,
      title: "Bushido Power & Hypertrophy",
      description: "Heavy resistance training with controlled eccentric tempos to maximize hypertrophy in chest, back, and arms.",
      goal: "Build Muscle",
      level: "Advanced",
      duration: "50 Min",
      calories: "440 kcal",
      image: "hero-5.jpg",
      exerciseIds: [2, 4, 7, 8]
    },
    {
      id: 6,
      title: "Zen Evening Mobility & Wind Down",
      description: "Decompress after a demanding day with therapeutic stretching, hamstring lengthening, and parasympathetic breathing.",
      goal: "Samurai Mind & Body",
      level: "Beginner",
      duration: "15 Min",
      calories: "85 kcal",
      image: "hero-6.jpg",
      exerciseIds: [12, 9, 6]
    }
  ],

  exercises: [
    {
      id: 1,
      title: "Incline Dumbbell Chest Press",
      bodypart: "Chest",
      equipment: "Dumbbells",
      level: "Intermediate",
      sets: 4,
      reps: "10-12",
      rest: 60,
      image: "ex-1.jpg",
      video: "videos/ex-1.mp4",
      instructions: "Set bench to 30-45 degree angle. Press dumbbells upward with controlled speed, squeeze pectorals at the peak, then lower slowly with elbows at 45 degrees.",
      tips: "Keep shoulder blades retracted and feet planted firmly on the floor for maximum power transfer."
    },
    {
      id: 2,
      title: "Standing Barbell Bicep Curl",
      bodypart: "Arms & Biceps",
      equipment: "Barbell",
      level: "Beginner",
      sets: 3,
      reps: "12",
      rest: 45,
      image: "ex-2.jpg",
      video: "videos/ex-2.mp4",
      instructions: "Stand tall with chest proud. Curl barbell upwards towards shoulders without swaying your lower back. Contract biceps forcefully at the top and lower under full control.",
      tips: "Pin your elbows to your ribcage to prevent deltoid takeover."
    },
    {
      id: 3,
      title: "Samurai Bodyweight Deep Squat",
      bodypart: "Legs & Glutes",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 4,
      reps: "15-20",
      rest: 45,
      image: "ex-3.jpg",
      video: "videos/ex-3.mp4",
      instructions: "Stand with feet shoulder-width apart. Lower your hips back and down until thighs are parallel to the ground or deeper. Drive up powerfully through midfoot and heels.",
      tips: "Keep torso upright and gaze forward, breathing deeply as you sink down."
    },
    {
      id: 4,
      title: "Seated Cable Lat Row",
      bodypart: "Back",
      equipment: "Cable Machine",
      level: "Intermediate",
      sets: 4,
      reps: "10-12",
      rest: 60,
      image: "ex-4.jpg",
      video: "videos/ex-4.mp4",
      instructions: "Sit with slight knee bend. Pull handle towards your lower abdomen while driving elbows back and squeezing shoulder blades tightly together.",
      tips: "Avoid excessive backward swinging. Let your back muscles do the work."
    },
    {
      id: 5,
      title: "Dumbbell Lateral Shoulder Raises",
      bodypart: "Shoulders",
      equipment: "Dumbbells",
      level: "Beginner",
      sets: 3,
      reps: "15",
      rest: 45,
      image: "ex-5.jpg",
      video: "videos/ex-5.mp4",
      instructions: "Hold dumbbells at your sides. Raise weights out to shoulder level with a slight bend in your elbows, leading with the lateral deltoid.",
      tips: "Pour the pitcher slightly at the apex for optimal side delt activation."
    },
    {
      id: 6,
      title: "Ikigai Mindful Plank Hold",
      bodypart: "Abs & Core",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 3,
      reps: "45-60s",
      rest: 30,
      image: "ex-6.jpg",
      video: "videos/ex-6.mp4",
      instructions: "Assume forearm plank position. Form a straight line from heels to head. Tuck pelvis, brace abdominal wall, and breathe in rhythmic 4-second cycles.",
      tips: "Do not let your hips sag or hike up. Think of turning your core into granite."
    },
    {
      id: 7,
      title: "Tricep Cable Rope Pushdown",
      bodypart: "Arms & Biceps",
      equipment: "Cable Machine",
      level: "Beginner",
      sets: 3,
      reps: "12-15",
      rest: 45,
      image: "ex-7.jpg",
      video: "videos/ex-7.mp4",
      instructions: "Grip rope attachment at chest level. Extend forearms downward, flaring the rope outwards at the bottom of the movement for complete tricep contraction.",
      tips: "Maintain locked elbows at your sides throughout the repetition."
    },
    {
      id: 8,
      title: "Conventional Barbell Deadlift",
      bodypart: "Back",
      equipment: "Barbell",
      level: "Advanced",
      sets: 4,
      reps: "6-8",
      rest: 90,
      image: "ex-8.jpg",
      video: "videos/ex-8.mp4",
      instructions: "Barbell over midfoot. Grip bar just outside legs. Engage lats, take the slack out of the bar, drive the earth away with your legs, and lock out hips proudly.",
      tips: "Treat the movement as a leg press into the floor while maintaining a rigid spine."
    },
    {
      id: 9,
      title: "Ikigai Breath & Overhead Sun Reach",
      bodypart: "Shoulders",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 3,
      reps: "10 Breaths",
      rest: 30,
      image: "hero-1.jpg",
      video: "videos/ex-9.mp4",
      instructions: "Stand tall with relaxed shoulders. Inhale deeply as you sweep both arms wide and overhead to full extension, opening the chest and upper back, then exhale slowly lowering arms.",
      tips: "Match every inch of arm movement to a smooth 4-second nasal inhale and exhale."
    },
    {
      id: 10,
      title: "Samurai High-Energy Jumping Jacks",
      bodypart: "Full Body",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 4,
      reps: "30 Sec",
      rest: 30,
      image: "hero-3.jpg",
      video: "videos/ex-10.mp4",
      instructions: "Spring rhythmically off the balls of your feet, snapping feet wide while sweeping arms overhead in a full arc, then rebound smoothly back to a tall athletic stance.",
      tips: "Land softly on the balls of your feet with engaged calves and braced core."
    },
    {
      id: 11,
      title: "Samurai Seated Oblique Twist",
      bodypart: "Abs & Core",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 3,
      reps: "20 Twists",
      rest: 40,
      image: "hero-4.jpg",
      video: "videos/ex-11.mp4",
      instructions: "Balance in a tall V-sit on your mat with knees bent and chest proud. Rotate torso rhythmically from side to side through the obliques while keeping hips anchored.",
      tips: "Lead each rotation with your ribcage and eyes rather than rushing just the hands."
    },
    {
      id: 12,
      title: "Zen Hamstring & Spine Mobility Fold",
      bodypart: "Legs & Glutes",
      equipment: "Bodyweight",
      level: "Beginner",
      sets: 3,
      reps: "8 Slow Reps",
      rest: 30,
      image: "hero-6.jpg",
      video: "videos/ex-12.mp4",
      instructions: "Stand hip-width apart with soft knees. Hinge smoothly at the hips as you glide hands down toward your shins on a slow exhale, lengthening hamstrings and lumbar spine.",
      tips: "Keep tension gentle and rhythmic; never force or bounce at the bottom stretch."
    }
  ],

  quotes: [
    {
      id: 1,
      quote: "Happiness is not by chance, but by choice. Train your mind as a samurai sharpens his blade.",
      author: "Manny Anchan",
      book: "Happiness Samurai"
    },
    {
      id: 2,
      quote: "All adults were once children, but only a select few who follow their Ikigai remember it.",
      author: "Manny Anchan",
      book: "Happiness Memoir"
    },
    {
      id: 3,
      quote: "When your physical energy meets your true purpose, happiness ceases to be a pursuit and becomes your state of being.",
      author: "Manny Anchan",
      book: "Happiness Conversations"
    },
    {
      id: 4,
      quote: "True strength lies not in never falling, but in rising with grace, honor, and a smile every time.",
      author: "Manny Anchan",
      book: "Happiness Samurai"
    },
    {
      id: 5,
      quote: "Master the first step with devotion, and the staircase of a thousand possibilities unfolds under your feet.",
      author: "Manny Anchan",
      book: "Happiness Loading"
    }
  ],

  recipes: [
    {
      id: 1,
      title: "Samurai Superfood Power Smoothie",
      category: "Breakfast",
      calories: "320 kcal",
      time: "5 Min",
      servings: 1,
      image: "recipe-1.jpg",
      ingredients: ["1 cup almond milk", "1 scoop vanilla protein", "1 cup organic spinach", "1/2 banana", "1 tbsp chia seeds", "1 tsp matcha powder"],
      instructions: "Blend all ingredients at high speed until silky smooth. Consume 30 minutes before or after your workout for sustained vitality."
    },
    {
      id: 2,
      title: "Wild Salmon with Ikigai Greens",
      category: "Lunch / Dinner",
      calories: "480 kcal",
      time: "20 Min",
      servings: 2,
      image: "recipe-2.jpg",
      ingredients: ["2 salmon fillets (6oz each)", "2 cups steamed bok choy", "1 tbsp sesame oil", "1 tbsp tamari soy sauce", "1 tsp fresh grated ginger"],
      instructions: "Pan-sear salmon in sesame oil for 4 minutes per side until skin is crisp. Drizzle ginger tamari dressing over steamed bok choy and salmon."
    },
    {
      id: 3,
      title: "High-Protein Quinoa Buddha Bowl",
      category: "Lunch",
      calories: "410 kcal",
      time: "15 Min",
      servings: 1,
      image: "recipe-3.jpg",
      ingredients: ["1 cup cooked quinoa", "1/2 cup edamame", "1/2 sliced avocado", "1/2 cup roasted chickpeas", "2 tbsp tahini dressing"],
      instructions: "Layer fluffy quinoa at the base. Top with colorful rows of avocado, edamame, and chickpeas. Drizzle tahini lemon dressing across the top."
    },
    {
      id: 4,
      title: "Antioxidant Zen Berry Protein Oatmeal",
      category: "Breakfast",
      calories: "360 kcal",
      time: "10 Min",
      servings: 1,
      image: "recipe-4.jpg",
      ingredients: ["1/2 cup rolled oats", "1 cup water or oat milk", "1/2 cup fresh blueberries & raspberries", "1 tbsp crushed walnuts", "1 scoop whey or plant protein"],
      instructions: "Simmer oats in milk for 5 minutes. Stir in protein powder off heat, then top with berries, walnuts, and a drizzle of raw honey."
    }
  ],

  posts: [
    {
      id: 1,
      title: "How Physical Movement Unlocks Your Ikigai",
      date: "Oct 20, 2026",
      tag: "Mindset",
      image: "post_1518211526.jpg",
      summary: "When you break a sweat with intention, you quiet the internal noise and hear your true inner calling."
    },
    {
      id: 2,
      title: "The Samurai Morning Ritual: 3 Habits for Joy",
      date: "Oct 18, 2026",
      tag: "Habits",
      image: "post_1518211699.jpg",
      summary: "Gratitude, purposeful movement, and cold hydration: the holy trinity of a morning geared for peak fulfillment."
    },
    {
      id: 3,
      title: "Why Rest is Just as Sacred as Effort",
      date: "Oct 15, 2026",
      tag: "Recovery",
      image: "post_1518211836.jpg",
      summary: "The legendary katana sword is forged in fire but cooled in stillness. Your body requires the exact same balance."
    }
  ]
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = APP_DATA;
}
