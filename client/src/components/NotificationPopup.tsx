import { useEffect, useState } from 'react';
import { X, Bell, Star, FileText, Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { format } from 'date-fns';
import RatedItemModal from './RatedItemModal';
import { useAuthStore } from '../store/authStore';

interface Notification {
  id: string;
  message: string;
  created_at: string;
  read: boolean;
  log_id?: string;
  notification_type?: 'procedure' | 'presentation' | 'rated' | 'log_dismissed';
}

export default function NotificationPopup() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showPopup, setShowPopup] = useState(false);
  const [selectedItem, setSelectedItem] = useState<{ item: any; type: 'procedure' | 'presentation' } | null>(null);
  const [loadingItem, setLoadingItem] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuthStore();

  useEffect(() => {
    fetchUnreadNotifications();
  }, []);

  const fetchUnreadNotifications = async () => {
    try {
      const response = await api.get('/notifications');
      const unread = response.data.filter((n: Notification) => !n.read);

      if (unread.length > 0) {
        // Track which notification IDs we've already shown the popup for
        const shownIds = JSON.parse(sessionStorage.getItem('shownNotificationIds') || '[]');
        const newNotifications = unread.filter((n: Notification) => !shownIds.includes(n.id));

        if (newNotifications.length > 0) {
          setNotifications(unread);
          setShowPopup(true);
          // Mark all current unread IDs as shown
          const allIds = unread.map((n: Notification) => n.id);
          sessionStorage.setItem('shownNotificationIds', JSON.stringify(allIds));
        }
      }
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
    }
  };

  const markAsRead = async (notificationId: string) => {
    try {
      await api.put(`/notifications/${notificationId}/read`);
      // Immediately update local state
      setNotifications(prev => prev.filter(n => n.id !== notificationId));

      // Close popup if no more notifications
      if (notifications.length === 1) {
        setShowPopup(false);
      }
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications([]);
      setShowPopup(false);
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  const closePopup = () => {
    setShowPopup(false);
  };

  const handleRateNow = async (notification: Notification, autoMarkRead: boolean = false) => {
    // For rated notifications, fetch and show modal
    if (notification.notification_type === 'rated' && notification.log_id) {
      if (autoMarkRead) {
        await markAsRead(notification.id);
      }
      setShowPopup(false);
      await fetchAndShowRatedItem(notification.log_id);
      return;
    }

    // For rated notifications without log_id (general comments) — go to analytics
    if (notification.notification_type === 'rated' && !notification.log_id) {
      if (autoMarkRead) {
        await markAsRead(notification.id);
      }
      setShowPopup(false);
      navigate('/analytics');
      return;
    }

    // For actionable notifications (procedure/presentation to rate)
    if (autoMarkRead) {
      await markAsRead(notification.id);
    }

    // Close popup first
    setShowPopup(false);

    // Navigate based on notification type and user role
    if (notification.notification_type === 'log_dismissed') {
      navigate(notification.log_id ? `/all-procedures?procedureId=${encodeURIComponent(notification.log_id)}` : '/all-procedures');
    } else if (notification.notification_type === 'procedure') {
      if (user?.role === 'RESIDENT') {
        navigate('/logs-to-rate');
      } else {
        navigate('/unresponded-logs?tab=procedures');
      }
    } else if (notification.notification_type === 'presentation') {
      if (notification.message?.includes('assigned to present') || notification.message?.includes('cancelled')) {
        navigate('/presentations?tab=assigned');
      } else if (user?.role === 'RESIDENT') {
        navigate('/logs-to-rate');
      } else {
        navigate('/unresponded-logs?tab=presentations');
      }
    }
  };

  const fetchAndShowRatedItem = async (logId: string) => {
    try {
      setLoadingItem(true);
      // Determine if it's a procedure or presentation
      // Procedures have UUID format (with dashes), presentations are numeric
      const isProcedure = logId.includes('-');

      if (isProcedure) {
        // Fetch all logs to find this one
        const response = await api.get('/logs/my-logs?yearId=all');
        const procedure = response.data.find((p: any) => p.id === logId);
        if (procedure) {
          setSelectedItem({ item: procedure, type: 'procedure' });
        } else {
          console.error('Procedure not found with ID:', logId);
          alert('Could not find the rated procedure. It may have been deleted.');
        }
      } else {
        // Fetch all presentations to find this one
        const response = await api.get('/presentations/my-presentations');
        const presentation = response.data.find((p: any) => p.id === parseInt(logId));
        if (presentation) {
          setSelectedItem({ item: presentation, type: 'presentation' });
        } else {
          console.error('Presentation not found with ID:', logId);
          alert('Could not find the rated presentation. It may have been deleted.');
        }
      }
    } catch (error) {
      console.error('Failed to fetch rated item:', error);
      alert('Failed to load details. Please try again.');
    } finally {
      setLoadingItem(false);
    }
  };

  const getNotificationColor = (type?: string) => {
    switch (type) {
      case 'procedure':
        return {
          bg: 'bg-blue-50',
          border: 'border-blue-500',
          icon: Activity,
          iconColor: 'text-blue-600',
          buttonBg: 'bg-blue-600 hover:bg-blue-700'
        };
      case 'presentation':
        return {
          bg: 'bg-green-50',
          border: 'border-green-500',
          icon: FileText,
          iconColor: 'text-green-600',
          buttonBg: 'bg-green-600 hover:bg-green-700'
        };
      case 'rated':
        return {
          bg: 'bg-purple-50',
          border: 'border-purple-500',
          icon: Star,
          iconColor: 'text-purple-600',
          buttonBg: 'bg-purple-600 hover:bg-purple-700'
        };
      default:
        return {
          bg: 'bg-gray-50',
          border: 'border-gray-500',
          icon: Bell,
          iconColor: 'text-gray-600',
          buttonBg: 'bg-gray-600 hover:bg-gray-700'
        };
    }
  };

  if (!showPopup || notifications.length === 0) {
    // Still render modal and loading overlay if selected
    return (
      <>
        {loadingItem && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            </div>
          </div>
        )}
        {selectedItem ? (
          <RatedItemModal
            item={selectedItem.item}
            itemType={selectedItem.type}
            onClose={() => setSelectedItem(null)}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full max-h-[80vh] overflow-hidden animate-slideUp">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="bg-white/20 backdrop-blur-xs rounded-lg p-2">
              <Bell className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">New Notifications</h3>
              <p className="text-blue-100 text-xs">
                {notifications.length} unread {notifications.length === 1 ? 'notification' : 'notifications'}
              </p>
            </div>
          </div>
          <button
            onClick={closePopup}
            className="text-white hover:bg-white/20 rounded-lg p-1 transition-colors"
            aria-label="Close"
          >
            <X size={24} />
          </button>
        </div>

        {/* Notifications List */}
        <div className="overflow-y-auto max-h-[calc(80vh-180px)] p-4 space-y-3">
          {notifications.map((notification) => {
            const colorScheme = getNotificationColor(notification.notification_type);
            const Icon = colorScheme.icon;
            const isActionable = (notification.notification_type === 'procedure' || notification.notification_type === 'presentation' || notification.notification_type === 'log_dismissed') && !notification.message?.includes('cancelled');
            const isRated = notification.notification_type === 'rated';
            const isClickable = isActionable || isRated;

            return (
              <div
                key={notification.id}
                onClick={() => isClickable && handleRateNow(notification, true)}
                className={`${colorScheme.bg} border-l-4 ${colorScheme.border} rounded-lg p-4 hover:shadow-md transition-all ${isClickable ? 'cursor-pointer' : ''}`}
              >
                <div className="flex items-start space-x-3">
                  <div className={`${colorScheme.iconColor} mt-1`}>
                    <Icon size={20} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-gray-800 font-medium">
                      {notification.message}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      {format(new Date(notification.created_at), 'MMM dd, yyyy h:mm a')}
                    </p>

                    {/* Action Buttons */}
                    <div className="flex items-center space-x-2 mt-3">
                      {isActionable && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRateNow(notification, true);
                          }}
                          className={`${colorScheme.buttonBg} text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors`}
                        >
                          {notification.notification_type === 'procedure' ? 'Rate Procedure'
                                  : notification.notification_type === 'log_dismissed' ? 'Open Procedure'
                            : notification.message?.includes('assigned to present') ? 'View Assignment'
                            : notification.message?.includes('ready for rating') ? 'Rate Presentation'
                            : 'View'}
                        </button>
                      )}
                      {isRated && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRateNow(notification, true);
                          }}
                          className={`${colorScheme.buttonBg} text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors`}
                        >
                          View Details
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(notification.id);
                        }}
                        className="text-gray-600 hover:text-gray-800 text-xs font-semibold"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-200 px-6 py-4 bg-gray-50 flex justify-between items-center">
          <button
            onClick={markAllAsRead}
            className="text-sm text-blue-600 hover:text-blue-800 font-semibold"
          >
            Mark all as read
          </button>
          <button
            onClick={closePopup}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            Close
          </button>
        </div>
      </div>
      </div>

      {/* Loading Overlay */}
      {loadingItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          </div>
        </div>
      )}

      {/* Rated Item Modal */}
      {selectedItem && (
        <RatedItemModal
          item={selectedItem.item}
          itemType={selectedItem.type}
          onClose={() => setSelectedItem(null)}
        />
      )}
    </>
  );
}
