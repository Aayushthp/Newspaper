import WidgetKit
import SwiftUI

// MARK: - Models

struct NewsHeadline: Decodable {
    let id: String
    let title: String
    let audio_url: String?
}

// MARK: - API Client

class SupabaseClient {
    // Note: User needs to replace these in Xcode with their actual Supabase URL & Key
    static let supabaseUrl = "https://jbybfjpyrtbwmjhnnyjv.supabase.co" 
    static let publicApiKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpieWJmanB5cnRid21qaG5ueWp2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM0NzAwMjksImV4cCI6MjA4OTA0NjAyOX0.LENGCm39gChG6IwvVU60IetM6WKA8rnqZOh-CwIvpv8"
    
    static func fetchTopHeadline() async throws -> NewsHeadline? {
        guard let url = URL(string: "\(supabaseUrl)/rest/v1/daily_news?select=id,title,audio_url&order=created_at.desc&limit=1") else {
            return nil
        }
        
        var request = URLRequest(url: url)
        request.setValue("Bearer \(publicApiKey)", forHTTPHeaderField: "Authorization")
        request.setValue(publicApiKey, forHTTPHeaderField: "apikey")
        
        let (data, _) = try await URLSession.shared.data(for: request)
        let decoder = JSONDecoder()
        let articles = try decoder.decode([NewsHeadline].self, from: data)
        
        return articles.first
    }
}

// MARK: - Timeline Provider

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> HeadlineEntry {
        HeadlineEntry(date: Date(), headline: NewsHeadline(id: "1", title: "Global Markets Tremble as New Tariffs Loom", audio_url: nil))
    }

    func getSnapshot(in context: Context, completion: @escaping (HeadlineEntry) -> ()) {
        let entry = HeadlineEntry(date: Date(), headline: NewsHeadline(id: "1", title: "Top Story Loading...", audio_url: nil))
        completion(entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> ()) {
        Task {
            let currentDate = Date()
            let refreshDate = Calendar.current.date(byAdding: .hour, value: 1, to: currentDate)!
            
            do {
                let article = try await SupabaseClient.fetchTopHeadline()
                let entry = HeadlineEntry(date: currentDate, headline: article)
                let timeline = Timeline(entries: [entry], policy: .after(refreshDate))
                completion(timeline)
            } catch {
                let entry = HeadlineEntry(date: currentDate, headline: nil)
                let timeline = Timeline(entries: [entry], policy: .after(refreshDate))
                completion(timeline)
            }
        }
    }
}

// MARK: - Widget Entry

struct HeadlineEntry: TimelineEntry {
    let date: Date
    let headline: NewsHeadline?
}

// MARK: - Widget View

struct DailyAegisWidgetEntryView : View {
    var entry: Provider.Entry
    
    // Minimalist 1920s architecture styles in SwiftUI
    var body: some View {
        ZStack {
            Color(red: 245/255, green: 245/255, blue: 240/255) // #F5F5F0 Paper
            
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("THE DAILY AEGIS")
                        .font(.system(size: 10, weight: .bold, design: .serif))
                        .tracking(2)
                        .foregroundColor(Color(red: 26/255, green: 26/255, blue: 26/255))
                    
                    Spacer()
                    
                    Text("LATEST")
                        .font(.system(size: 8, weight: .medium, design: .serif))
                        .padding(.horizontal, 4)
                        .padding(.vertical, 2)
                        .border(Color.black, width: 1)
                }
                .padding(.bottom, 2)
                .border(width: 1, edges: [.bottom], color: Color.black.opacity(0.3))
                
                if let headline = entry.headline {
                    Text(headline.title)
                        .font(.system(size: 14, weight: .bold, design: .serif))
                        .foregroundColor(Color.black.opacity(0.9))
                        .lineLimit(3)
                    
                    Spacer()
                    
                    // Listen Shortcut using Link for deep linking to the Capacitor app
                    Link(destination: URL(string: "dailyaegis://listen/\(headline.id)")!) {
                        HStack {
                            Image(systemName: "play.circle.fill")
                            Text("LISTEN")
                                .font(.system(size: 10, weight: .bold, design: .default))
                        }
                        .padding(.vertical, 4)
                        .padding(.horizontal, 8)
                        .background(Color.black)
                        .foregroundColor(Color(red: 245/255, green: 245/255, blue: 240/255))
                    }
                } else {
                    Text("No transmissions received. Press silent.")
                        .font(.system(size: 12, design: .serif))
                        .italic()
                        .foregroundColor(.gray)
                }
            }
            .padding()
        }
    }
}

// Helper to add bottom border
extension View {
    func border(width: CGFloat, edges: [Edge], color: Color) -> some View {
        overlay(EdgeBorder(width: width, edges: edges).foregroundColor(color))
    }
}

struct EdgeBorder: Shape {
    var width: CGFloat
    var edges: [Edge]
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for edge in edges {
            var x: CGFloat {
                switch edge {
                case .top, .bottom, .leading: return rect.minX
                case .trailing: return rect.maxX - width
                }
            }
            var y: CGFloat {
                switch edge {
                case .top, .leading, .trailing: return rect.minY
                case .bottom: return rect.maxY - width
                }
            }
            var w: CGFloat {
                switch edge {
                case .top, .bottom: return rect.width
                case .leading, .trailing: return width
                }
            }
            var h: CGFloat {
                switch edge {
                case .top, .bottom: return width
                case .leading, .trailing: return rect.height
                }
            }
            path.addRect(CGRect(x: x, y: y, width: w, height: h))
        }
        return path
    }
}

@main
struct DailyAegisWidget: Widget {
    let kind: String = "DailyAegisWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            DailyAegisWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Daily Aegis Dispatch")
        .description("The latest unbiased global headlines.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
