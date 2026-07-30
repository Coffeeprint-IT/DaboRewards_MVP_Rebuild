import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, MapPin, Phone, Clock } from 'lucide-react';
import { useNavigate } from 'react-router';

export function Partners() {
  const navigate = useNavigate();

  const allPartners = [
    {
      id: 1,
      name: 'Coffee Bean & Tea',
      location: '123 Main St, Downtown',
      distance: '0.2 km',
      outlets: 5,
      phone: '+1 234-567-8900',
      hours: '7:00 AM - 10:00 PM',
    },
    {
      id: 2,
      name: 'Pizza Hut',
      location: '456 Oak Ave, Midtown',
      distance: '0.5 km',
      outlets: 8,
      phone: '+1 234-567-8901',
      hours: '11:00 AM - 11:00 PM',
    },
    {
      id: 3,
      name: 'KFC',
      location: '789 Pine Rd, Uptown',
      distance: '0.8 km',
      outlets: 12,
      phone: '+1 234-567-8902',
      hours: '10:00 AM - 10:00 PM',
    },
    {
      id: 4,
      name: 'StarBucks Coffee',
      location: '321 Elm St, Central',
      distance: '1.2 km',
      outlets: 15,
      phone: '+1 234-567-8903',
      hours: '6:00 AM - 9:00 PM',
    },
    {
      id: 5,
      name: 'Subway',
      location: '654 Maple Dr, Westside',
      distance: '1.5 km',
      outlets: 6,
      phone: '+1 234-567-8904',
      hours: '8:00 AM - 9:00 PM',
    },
    {
      id: 6,
      name: 'Burger King',
      location: '987 Cedar Ln, Eastside',
      distance: '1.8 km',
      outlets: 9,
      phone: '+1 234-567-8905',
      hours: '10:00 AM - 11:00 PM',
    },
  ];

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">Our Partners</h1>
              <p className="text-gray-600 text-sm mt-0.5">{allPartners.length} partners nearby</p>
            </div>
          </div>
        </div>

        {/* Partners List */}
        <div className="px-6 py-6 space-y-3">
          {allPartners.map((partner) => (
            <div
              key={partner.id}
              className="p-5 rounded-2xl bg-white border border-gray-200 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <h3 className="text-gray-900 font-bold text-lg">{partner.name}</h3>

                  <div className="flex items-start gap-1.5 text-gray-600 text-sm mt-2">
                    <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span className="flex-1">{partner.location}</span>
                  </div>

                  <div className="flex items-center gap-1.5 text-gray-600 text-sm mt-1.5">
                    <Phone className="w-4 h-4 flex-shrink-0" />
                    <span>{partner.phone}</span>
                  </div>

                  <div className="flex items-center gap-1.5 text-gray-600 text-sm mt-1.5">
                    <Clock className="w-4 h-4 flex-shrink-0" />
                    <span>{partner.hours}</span>
                  </div>

                  <div className="flex items-center gap-4 mt-3 pt-3 border-t border-gray-100">
                    <div className="flex items-center gap-2">
                      <span className="text-[#52B4F7] font-semibold text-sm">{partner.distance}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-gray-500 text-sm">{partner.outlets} outlets</span>
                    </div>
                  </div>
                </div>
              </div>

              <button className="w-full mt-4 bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-3 rounded-full font-semibold shadow-sm">
                View Outlet Locations
              </button>
            </div>
          ))}
        </div>
      </div>
    </PWAWrapper>
  );
}
