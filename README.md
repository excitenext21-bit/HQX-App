# Happiness Samurai — Mobile App

A standalone, dedicated mobile application simulator and backend suite for Happiness Samurai.
Contains **zero website files** — strictly mobile application logic, assets, and backend APIs.

---

## Quick Start (Run Locally)

From within this folder:
```bash
npm start
```
Or:
```bash
node server.js
```

Then open your browser to:
👉 **[http://localhost:5000](http://localhost:5000)**

---

## Features & Screens

1. **Authentication Model (Login Screen)**
   - Email & Password sign-in
   - "Continue as Guest" one-click bypass
   - Remember Me state retention
   - Session logout from the user profile

2. **Physical Smartphone Simulator Chassis**
   - **Device Presets:** iPhone 15 Pro (with dynamic island & camera), Google Pixel 8, and Tablet
   - **Controls:** Portrait / Landscape orientation rotation, 85% / 100% zoom scaling
   - **Audio Effects:** Dynamic audio countdown and workout completion chimes via Web Audio API, voice guidance via Web Speech API

3. **Home Dashboard**
   - Daily Ikigai Quote with text-to-speech audio player
   - Daily Samurai streak & stats
   - Quick Goal filters (Build Muscle, Lose Weight, Stay Fit & Agile, Samurai Mind & Body)
   - Recommended workout cards

4. **Workouts Explorer**
   - Filter by Goal, Fitness Level, Body Part, and Equipment
   - Full workout details with estimated duration, calories burned, and exercise sequence

5. **Interactive Workout Player**
   - Exercise timer with countdown and visual progress ring
   - Next-up exercise preview
   - Pause / Resume / Skip controls
   - Real-time audio beeps and completion toast

6. **Exercise Encyclopedia**
   - 93 authentic exercise and workout photography assets
   - Step-by-step form instructions and targeted muscle groups

7. **Nutrition & Samurai Recipes**
   - Protein-packed, clean recipes designed for recovery and mindfulness

8. **Wisdom & Quotes**
   - Curated quotes by Manoj "Manny" Anchan and Samurai philosophy

---

## Folder Structure

```
Happiness-App/
├── index.html        # Main mobile app interface and device simulator
├── app.css           # Modern mobile design system & responsive simulator styles
├── app.js            # Client-side state machine, workout runner, and view router
├── data.js           # Structured database of workouts, exercises, and recipes
├── images/           # 93 high-res exercise and workout photos
├── assets/           # App branding (logo, Manny Anchan profile photo)
├── backend/          # Original PHP/MySQL API endpoints (GoFit architecture)
│   ├── admin/        # Admin management portal
│   ├── controller/   # Backend controllers
│   ├── json/         # API endpoints (data_workouts.php, data_exercises.php, etc.)
│   └── views/        # Admin views
├── server.js         # Lightweight zero-dependency HTTP server (Port 5000)
└── package.json      # NPM scripts
```
