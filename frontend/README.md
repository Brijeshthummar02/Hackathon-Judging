# Hackathon Judging System - Frontend

A modern React frontend for the Hackathon Judging System built with Vite and Tailwind CSS.

## 🚀 Tech Stack

- **Framework**: React 19 with Vite
- **Styling**: Tailwind CSS with shadcn/ui components
- **Routing**: React Router DOM v7
- **Authentication**: JWT-based with axios interceptors
- **Forms**: React Hook Form with Zod validation
- **Charts**: Recharts for data visualization
- **Icons**: Lucide React

## 🎨 Brand Colors

| Color | Hex | Usage |
|-------|-----|-------|
| Primary | `#10367D` | Main brand color, buttons, headers |
| Secondary | `#A5CE00` | Accents, success states, highlights |
| Neutral | `#EBEBEB` | Backgrounds, borders |

## 📦 Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

### Environment Variables

Create a `.env` file in the frontend directory:

```env
VITE_BACKEND_URL=http://localhost:8000
```

## 📁 Project Structure

```
frontend/
├── public/
│   └── favicon.svg         # App favicon
├── src/
│   ├── components/
│   │   ├── ui/             # shadcn/ui components
│   │   ├── AdminLayout.js  # Admin dashboard layout
│   │   └── JudgeLayout.js  # Judge dashboard layout
│   ├── context/
│   │   └── AuthContext.jsx # Authentication state
│   ├── hooks/              # Custom React hooks
│   ├── lib/
│   │   └── utils.js        # Utility functions
│   ├── pages/
│   │   ├── admin/          # Admin pages
│   │   ├── judge/          # Judge pages
│   │   └── Login.js        # Login page
│   ├── App.jsx             # Main app component
│   ├── App.css             # App styles
│   ├── index.css           # Global styles
│   └── main.jsx            # Entry point
├── index.html              # HTML template
├── vite.config.js          # Vite configuration
├── tailwind.config.js      # Tailwind configuration
└── package.json            # Dependencies
```

## 🔐 User Roles

### Admin Dashboard
- Manage judges (create, edit, delete)
- Manage teams (add, edit, remove)
- Define judging criteria
- Assign teams to judges
- View final results and export

### Judge Interface
- View assigned teams
- Score teams based on criteria
- Add remarks/comments
- Track scoring progress

## 🔑 First Login

The backend creates the first admin account on startup. See the root README for how its password is set.

## 📜 Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint

## 📝 License

MIT License
