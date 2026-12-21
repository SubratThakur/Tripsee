# TripSee - Product Requirements Document (PRD)

**Version:** 1.0 (MVP)
**Author:** Product Team
**Status:** Draft
**Platform:** iOS, Android (React Native)
**Target Release:** MVP

---

# Vision

TripSee is a collaborative travel workspace that helps travelers **plan, organize, experience, and relive** their trips together.

Unlike itinerary apps that only help with planning, TripSee becomes the single shared workspace used before, during, and after every trip.

---

# Product Goals

TripSee should help users:

- Create and organize trips effortlessly
- Collaborate with friends and family
- Build detailed day-wise itineraries
- Track trip progress while traveling
- Manage shared expenses
- Preserve trip memories
- Discover and reuse public itineraries

---

# Core Principles

- Mobile-first experience
- Collaboration over communication
- Offline-friendly
- Privacy-first
- Beautiful visualizations
- Simple and intuitive

---

# User Roles

## Admin

Can:

- Create trips
- Edit itinerary
- Invite users
- Remove users
- Manage permissions
- Publish trip
- Delete trip

---

## Traveler

Can:

- View itinerary
- Suggest itinerary changes
- Vote in polls
- Upload media
- Add expenses
- Mark activities complete
- Add notes

---

## Follower

Can:

- View public itinerary
- View shared progress
- View media
- React and comment (optional)

Cannot edit.

---

# Trip Privacy

## Private

Visible only to invited travelers.

---

## Public

Visible to everyone.

Users can:

- View
- Bookmark
- Copy itinerary
- Follow trip

---

# Trip Types

- Domestic
- International
- Multi-country
- Road Trip
- Solo
- Group
- Family
- Business

---

# Trip Creation

Users can create trips in two ways.

## Option 1 — Fixed Dates

Example

- Start Date
- End Date

TripSee calculates:

- Total days
- Countdown
- Daily itinerary

---

## Option 2 — Flexible Trip

Users only specify:

- Number of days

Example

Japan

10 Days

Later they can assign dates.

Useful for:

- Dream trips
- Tentative plans
- Bucket list trips

---

# Trip Workspace

Every trip has its own workspace.

```
Trip
│
├── Overview
├── Itinerary
├── Travelers
├── Decisions
├── Expenses
├── Media
└── Insights
```

---

# Module 1 — Overview

Displays

- Trip Name
- Cover Image
- Destination(s)
- Travelers
- Countdown
- Status
- Duration
- Budget
- Total Distance
- Weather (Future)
- Trip Progress

---

# Module 2 — Smart Itinerary

The heart of TripSee.

Users create a day-wise itinerary.

Each day contains:

- Activities
- Locations
- Notes
- Transportation

Example

```
Day 4

08:00 Breakfast

10:00 Louvre Museum

14:00 Lunch

16:00 Eiffel Tower

20:00 Seine Cruise
```

---

## Activity

Each activity contains:

- Title
- Category
- Start Time
- End Time
- Description
- Location
- Map Pin
- Notes
- Estimated Duration

Categories

- Flight
- Train
- Hotel
- Restaurant
- Activity
- Shopping
- Beach
- Museum
- Hiking
- Custom

---

## Adding Activities

Users can:

- Search destinations
- Search restaurants
- Search attractions
- Search hotels
- Tap directly on map
- Drag & drop to reorder

TripSee automatically calculates travel time between activities.

---

## Transportation

Supported transport:

- Flight
- Road
- Walking
- Train
- Ferry
- Boat

Displayed in itinerary.

---

# Module 3 — Travelers

Invite users by:

- Email
- TripSee username
- Share Link

Roles

- Admin
- Traveler
- Follower

---

# Module 4 — Decisions (Polls)

Designed for group trips.

Polls help groups make decisions without switching to WhatsApp.

Examples

Before Trip

- Which hotel?
- Which dates?
- Which flight?

During Trip

- Dinner?
- Skip attraction?
- Leave now?

After Trip

- Publish itinerary?
- Next destination?

---

## Poll Types

### Single Choice

Example

```
Which hotel?

○ Hilton

○ Marriott

○ Airbnb
```

---

### Multiple Choice

```
Tomorrow

☑ Museum

☑ Shopping

☐ Beach
```

---

### Yes / No

```
Rent a Car?

👍 Yes

👎 No
```

---

Each poll includes:

- Title
- Description
- Options
- Creator
- Votes
- Deadline (optional)

---

# Module 5 — Shared Expenses

Every traveler can add expenses.

Example

```
Taxi

₹1500

Paid By

Subrat

Shared With

Rahul

Amit

Ankit
```

TripSee calculates:

- Total Spend
- Remaining Budget
- Who Owes Whom
- Simplified Settlements

---

Expense Categories

- Flight
- Hotel
- Taxi
- Food
- Shopping
- Tickets
- Fuel
- Miscellaneous

---

Expense Features

- Equal Split
- Custom Split
- Exclude Traveler
- Receipt Photo
- Notes

---

# Module 6 — Shared Media

Every traveler can upload:

- Photos
- Videos
- Notes

Media automatically grouped by:

- Day
- Destination

Example

```
Day 3

Photos

28

Videos

6

Notes

3
```

---

# Module 7 — Live Trip

When trip starts,

TripSee enters Live Mode.

Users can:

- View today's itinerary
- Mark activities complete
- Skip activities
- Add notes

Optional GPS

If user reaches destination,

TripSee suggests

```
You reached Eiffel Tower.

Mark as Visited?

✔ Yes

Later
```

GPS remains optional.

---

# Module 8 — Insights

After or during trip,

TripSee displays

- Countries
- Cities
- Total Distance
- Flight Hours
- Road Hours
- Walking Distance
- Total Expenses
- Photos
- Days Completed

---

## Visualizations

Animated Route

Shows movement across destinations.

---

Heatmap

Shows

- Most visited locations
- Time spent
- Distance covered

---

# Public Trips

Users may publish trips.

Public trips can be:

- Viewed
- Bookmarked
- Copied

This builds a community library.

---

# Search

Users can search:

- Trips
- Cities
- Countries
- Attractions
- Activities

---

# Notifications

- Trip starts tomorrow
- Activity reminder
- Poll ending soon
- Expense settlement reminder
- Traveler joined

---

# Offline Support

Users can access:

- Itinerary
- Notes
- Media
- Expenses

Offline.

Changes sync automatically.

---

# Future Features (Out of MVP)

- AI itinerary generation
- AI trip optimization
- Flight import
- Hotel booking
- Visa tracking
- Currency conversion
- Live location sharing
- Travel journal
- Automatic trip replay video
- Calendar integration
- Google Maps sync
- Apple Maps sync
- Weather integration
- Public travel community
- Achievement system

---

# Non-Functional Requirements

## Performance

- App launch < 2 seconds
- Itinerary load < 500 ms
- Offline-first architecture

---

## Security

- Private trips encrypted
- Secure sharing
- Role-based access

---

## Accessibility

- Dark mode
- Dynamic text sizing
- Screen reader support

---

# Success Metrics

## Engagement

- Trips created per user
- Average travelers per trip
- Activities added per trip

---

## Collaboration

- Invitations sent
- Polls created
- Expenses shared
- Media uploaded

---

## Retention

- Trips completed
- Public trips published
- Repeat trip creation

---

# MVP Scope Summary

### ✅ Included

- Trip creation (fixed/flexible)
- Day-wise itinerary
- Map-based destination planning
- Admin/Traveler/Follower roles
- Public & private trips
- Shared expenses with settlement
- Shared photos/videos/notes
- Polls for group decisions
- Live trip progress
- GPS-based visit suggestions (optional)
- Insights dashboard
- Animated route visualization
- Heatmap visualization
- Offline support

### ❌ Not Included (Future)

- Bookings
- AI planner
- Weather
- Visa management
- Currency converter
- Chat
- Gamification
- Travel replay video
- Calendar sync
- External booking integrations

---

# Product Positioning

> **TripSee is a collaborative travel workspace where groups can plan itineraries, make decisions, manage expenses, share memories, and experience every trip together—from the first idea to the final memory.**